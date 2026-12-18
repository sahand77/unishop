import type { PoolClient } from "pg";
import { randomUUID, randomBytes } from "node:crypto";
import { z } from "zod";
import { variationName } from "./catalog";
import { db, transaction } from "./db";
import { appliedDiscount } from "./discounts";
import { matchingRule, rules } from "./shipping";
import { provinces, type FulfillmentStatus, type Quote, type paymentLabels } from "./shared";

const offerId = z.string().regex(/^[a-z0-9-]{1,80}$/i);
export const linesSchema = z.array(z.object({
  id: offerId, quantity: z.number().int().min(1).max(99),
})).min(1).max(50).refine((lines) => new Set(lines.map((line) => line.id)).size === lines.length);
const cartOfferIds = z.array(offerId).min(1).max(50);
const purchasableOffers = `FROM offers o JOIN products p ON p.id=o.product_id
  WHERE o.id=ANY($1::text[]) AND o.active=1 AND o.archived=0 AND p.status='published'`;
const unitPrice = "COALESCE(o.sale_price,o.price) AS price";
export const provinceSchema = z.enum(provinces);
export { customerSchema } from "./recipient";
export type { Customer } from "./recipient";
import type { Customer } from "./recipient";
export type Status = keyof typeof paymentLabels;
export type Mode = "sandbox" | "live" | "simulator";
export const paymentProviderSchema = z.enum(["zarinpal", "digipay", "torobpay", "zibal"]);
export type PaymentProvider = z.infer<typeof paymentProviderSchema>;
type QuoteRow = {
  id: string; title: string; price: number; weight: number; image: string; available: number;
  category: string | null; attributes: string; options: string;
};
export type Order = {
  customer_id: string | null; tracking_code: string | null; id: string; attempt: string; secret: string; customer: Customer; quote: Quote; amount: number;
  authority: string | null; merchant_id: string | null; mode: Mode; status: Status;
  payment_provider: PaymentProvider; payment_redirect: string | null; payment_tracking: string | null; payment_delivered: boolean;
  fulfillment_status: FulfillmentStatus;
  reference: string | null; message: string | null; created: number; request_started: number;
};
type OrderRow = Omit<Order, "customer" | "quote" | "amount" | "created" | "request_started">
  & { customer: string; quote: string; amount: string; created: string; request_started: string };

function readOrder(row: OrderRow): Order {
  return { ...row, customer: JSON.parse(row.customer), quote: JSON.parse(row.quote),
    amount: Number(row.amount), created: Number(row.created), request_started: Number(row.request_started) };
}

export async function order(id: string, client: PoolClient | ReturnType<typeof db> = db()) {
  const { rows:[row] } = await client.query<OrderRow>("SELECT * FROM orders WHERE id=$1",[id]);
  return row && readOrder(row);
}

async function orderForUpdate(id: string, client: PoolClient) {
  const { rows:[row] } = await client.query<OrderRow>("SELECT * FROM orders WHERE id=$1 FOR UPDATE",[id]);
  return row && readOrder(row);
}

export async function orders() {
  const { rows } = await db().query<OrderRow>("SELECT * FROM orders ORDER BY created DESC");
  return rows.map(readOrder);
}

export async function cartAvailability(input: unknown, client: PoolClient | ReturnType<typeof db> = db()) {
  const ids = cartOfferIds.parse(input);
  const { rows } = await client.query<Pick<QuoteRow,"id" | "available" | "price">>(
    `SELECT o.id,o.stock AS available,${unitPrice} ${purchasableOffers}`,[ids]);
  return rows;
}

export async function quote(input: unknown, destination: unknown, city?: string, client: PoolClient | ReturnType<typeof db> = db(), discountCode?: unknown): Promise<Quote> {
  const lines = linesSchema.safeParse(input);
  const province = provinceSchema.safeParse(destination);
  if (!lines.success || !province.success) throw new Error("سبد خرید و استان را بررسی کنید.");
  const { rows } = await client.query<QuoteRow>(`SELECT o.id,p.title,${unitPrice},o.weight,
    CASE WHEN p.gallery @> jsonb_build_array(jsonb_build_object('kind','video','url',o.image)) THEN p.image ELSE coalesce(nullif(o.image,''),p.image) END AS image,o.stock AS available,
    p.category_id AS category,p.attributes,o.options
    ${purchasableOffers}`,[lines.data.map((line) => line.id)]);
  const offers = new Map(rows.map((row) => [row.id,row]));
  const categoryIds = new Set<string>();
  let subtotal = 0;
  let quantity = 0;
  let weight = 0;
  const items = lines.data.map((line) => {
    const row = offers.get(line.id);
    if (!row || row.available < line.quantity) throw new Error("موجودی یا وضعیت یکی از کالاهای سبد تغییر کرده است. سبد خرید را بررسی کنید.");
    if (row.category) categoryIds.add(row.category);
    subtotal += row.price * line.quantity;
    weight += row.weight * line.quantity;
    quantity += line.quantity;
    const variant = variationName(JSON.parse(row.attributes), JSON.parse(row.options));
    return { id: row.id, title: row.title, variant, quantity: line.quantity, price: row.price, image: row.image };
  });
  const rule = matchingRule(await rules(client), { province: province.data, city, categories: categoryIds, quantity, weight, subtotal });
  if (!rule) throw new Error("برای این سبد و مقصد، روش ارسال فعالی تعریف نشده است.");
  const discount = await appliedDiscount(discountCode, subtotal, client);
  return { subtotal, quantity, weight, shipping: rule.fee, total: subtotal - (discount?.amount ?? 0) + rule.fee, items,
    ...(discount && { discount }) };
}

export function createOrder(input: {
  customerId?: string; lines: unknown; customer: Customer; attempt: string; discountCode?: unknown;
  shown: Pick<Quote, "subtotal" | "shipping" | "total" | "discount">; mode: Mode; provider?: PaymentProvider;
}) {
  return transaction(async (client) => {
    const { rows:[existing] } = await client.query<OrderRow>("SELECT * FROM orders WHERE attempt=$1",[input.attempt]);
    if (existing && existing.customer_id !== (input.customerId ?? null)) throw new Error("لطفاً سفارش را دوباره ثبت کنید.");
    if (existing) return { order: readOrder(existing), fresh: false } as const;
    const pricing = await quote(input.lines, input.customer.province, input.customer.city, client, input.discountCode);
    if (pricing.total !== input.shown.total || pricing.shipping !== input.shown.shipping || pricing.subtotal !== input.shown.subtotal
      || pricing.discount?.code !== input.shown.discount?.code || pricing.discount?.amount !== input.shown.discount?.amount) {
      return { changed: pricing } as const;
    }
    const noPayment = pricing.total === 0;
    if (noPayment) await deductStock(client, pricing.items);
    const id = randomUUID();
    const { rows:[created] } = await client.query<OrderRow>(
      `INSERT INTO orders (id,attempt,secret,customer,quote,amount,mode,status,created,request_started,customer_id,message,payment_provider)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9,$10,$11,$12) RETURNING *`,
      [id,input.attempt,randomBytes(32).toString("hex"),JSON.stringify(input.customer),
        JSON.stringify(pricing),pricing.total * 10,input.mode,noPayment ? "paid" : "pending",Date.now(),
        input.customerId ?? null,noPayment ? "این سفارش نیازی به پرداخت نداشت." : null,input.provider ?? "zarinpal"]);
    return { order: readOrder(created), fresh: true } as const;
  });
}

export function reopenPayment(id: string) {
  return transaction(async client => {
    const current = await orderForUpdate(id, client);
    if (!current || current.fulfillment_status === "canceled" || current.status !== "failed") return null;
    const available = await cartAvailability(current.quote.items.map(line => line.id), client);
    const quantities = new Map(available.map(line => [line.id, line.available]));
    if (current.quote.items.some(line => (quantities.get(line.id) ?? 0) < line.quantity)) {
      throw new Error("موجودی یکی از کالاها برای پرداخت مجدد کافی نیست.");
    }
    const { rows } = await client.query<OrderRow>(
      "UPDATE orders SET status='pending', authority=NULL, merchant_id=NULL, message=NULL, reference=NULL, request_started=$2 WHERE id=$1 RETURNING *",
      [id, Date.now()]);
    return readOrder(rows[0]);
  });
}

export function canCancelOrder(item: Order) {
  if ((item.payment_provider === "torobpay" || item.payment_provider === "zibal") && item.authority && item.status !== "failed") return false;
  return item.fulfillment_status === "awaiting_confirmation" && ["pending", "review", "failed"].includes(item.status);
}

async function deductStock(client: PoolClient, items: Quote["items"], allowShortfall = false) {
  const shortages: string[] = [];
  for (const line of [...items].sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)) {
    const { rows: [offer] } = await client.query<{ stock: number }>("SELECT stock FROM offers WHERE id=$1 FOR UPDATE", [line.id]);
    const stock = offer?.stock ?? 0;
    if (stock < line.quantity) {
      if (!allowShortfall) throw new Error("موجودی کالا تغییر کرده است.");
      shortages.push([line.title, line.variant].filter(Boolean).join(" / ") + ` (${line.quantity - stock} عدد)`);
    }
    if (stock > 0) await client.query("UPDATE offers SET stock=$1 WHERE id=$2", [Math.max(0, stock - line.quantity), line.id]);
  }
  return shortages;
}

export function cancelOrder(id: string, by: "admin" | "customer" = "admin") {
  return transaction(async client => {
    const current = await orderForUpdate(id, client);
    if (!current) return false;
    if (current.fulfillment_status === "canceled") return true;
    if (!canCancelOrder(current)) return false;

    await client.query("UPDATE orders SET status='canceled', fulfillment_status='canceled', message=$2 WHERE id=$1",
      [id, by === "admin" ? "سفارش توسط مدیر لغو شد." : "سفارش توسط مشتری لغو شد."]);
    return true;
  }, { serialize: false });
}

type PaymentResult = { status: Status; note: string; reference?: string | null; tracking?: string };

export function settlePayment(attempt: Order, resolve: (current: Order, client: PoolClient) => PaymentResult | Promise<PaymentResult>) {
  return settleOrder(attempt.id, resolve, attempt);
}

export function settle(id: string, status: Status, note: string, reference: string | null = null, attempt?: Order) {
  return settleOrder(id, () => ({ status, note, reference }), attempt);
}

function settleOrder(id: string, resolve: (current: Order, client: PoolClient) => PaymentResult | Promise<PaymentResult>, attempt?: Order) {
  return transaction(async (client) => {
    const current = await orderForUpdate(id,client);
    if (!current) throw new Error("سفارش پیدا نشد.");
    if (attempt && (current.authority !== attempt.authority || current.request_started !== attempt.request_started)) return current;
    if (!["pending","review"].includes(current.status)) return current;
    const { status, note, reference = null, tracking = null } = await resolve(current, client);
    const shortages = status === "paid" ? await deductStock(client, current.quote.items, true) : [];
    const message = shortages.length ? `${note} موجودی برای تکمیل سفارش کافی نیست. کمبود: ${shortages.join("، ")}.` : note;
    const fulfillment = status === "canceled" ? "canceled" : current.fulfillment_status;
    const { rows:[updated] } = await client.query<OrderRow>(
      `UPDATE orders SET status=$1,message=$2,reference=$3,fulfillment_status=$4,
        payment_tracking=CASE WHEN $1='paid' THEN COALESCE($6,payment_tracking) ELSE COALESCE(payment_tracking,$6) END
        WHERE id=$5 RETURNING *`,
      [status,message,reference,fulfillment,id,tracking]);
    return readOrder(updated);
  }, { serialize: false });
}
