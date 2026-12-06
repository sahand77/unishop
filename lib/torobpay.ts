import { createHmac } from "node:crypto";
import { z } from "zod";
import { order, settle, settlePayment, type Order } from "./checkout";
import { db } from "./db";
import { readCredential } from "./integration-settings";
import { productUrl } from "./product-url";

const api = "https://cpg.torobpay.com/";
export const torobpayCredentials = z.object({
  clientId: z.string().trim().min(1).max(256),
  clientSecret: z.string().min(1).max(512),
  username: z.string().trim().min(1).max(256),
  password: z.string().min(1).max(512),
});
const settingsSchema = torobpayCredentials.extend({ enabled: z.boolean() });

function callbackUrl() {
  const url = new URL("/payment/torobpay/return", process.env.APP_URL ?? "http://127.0.0.1:3000");
  return url.protocol === "https:" ? url : undefined;
}

export async function torobpayStatus() {
  try {
    const raw = await readCredential("torobpay");
    if (!raw || !settingsSchema.parse(JSON.parse(raw)).enabled) return "disabled";
    return callbackUrl() ? "ready" : "requires_https";
  } catch {
    return "disabled";
  }
}

export function torobpayCallbackToken(item: Order) {
  return createHmac("sha256", item.secret).update("torobpay-callback").digest("hex");
}

async function request(path: string | URL, init: RequestInit) {
  const response = await fetch(new URL(path, api), {
    ...init, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(8000),
  });
  if (response.status >= 500 || response.status === 429) throw new Error("TorobPay unavailable");
  return response;
}

export async function torobpayAccessToken(credential: z.infer<typeof torobpayCredentials>) {
  const basic = Buffer.from(`${credential.clientId}:${credential.clientSecret}`).toString("base64");
  const response = await request("api/online/v1/oauth/token", {
    method: "POST",
    headers: { Authorization: `Basic ${basic}` },
    body: new URLSearchParams({
      grant_type: "password", scope: "online-merchant", username: credential.username, password: credential.password,
    }),
  });
  if (!response.ok) throw new Error(`TorobPay OAuth HTTP ${response.status}`);
  return z.object({ access_token: z.string().min(1) }).parse(await response.json()).access_token;
}

const envelope = z.object({ successful: z.boolean(), response: z.unknown().optional() });
const rial = z.union([z.number(), z.string().regex(/^\d+$/).transform(Number)]).pipe(z.int().nonnegative());
const transactionData = z.object({
  transactionId: z.string().optional(), amount: rial.optional(), status: z.string().optional(),
  referenceNumber: z.string().optional(),
});
const paymentTicket = transactionData.extend({
  amount: rial, paymentToken: z.string().min(1).max(512), paymentPageUrl: z.url(),
});

async function paymentRequest(access: string, operation: "token" | "status" | "verify" | "settle", fields: object, ticket?: string) {
  const url = new URL(`api/online/payment/v1/${operation}`, api);
  if (ticket) url.searchParams.set("paymentToken", ticket);
  const response = await request(url, {
    method: ticket ? "GET" : "POST",
    headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json", Accept: "application/json" },
    body: ticket ? undefined : JSON.stringify(fields),
  });
  const result = envelope.parse(await response.json());
  if (!response.ok && result.successful) throw new Error("Invalid TorobPay response");
  return result;
}

function checkTransaction(data: z.infer<typeof transactionData>, item: Order) {
  if ((data.transactionId != null && data.transactionId !== item.id) || (data.amount != null && data.amount !== item.amount)) {
    throw new Error("TorobPay transaction mismatch");
  }
}

export async function startTorobpay(item: Order) {
  try {
    const active = settingsSchema.parse(JSON.parse(await readCredential("torobpay") ?? "{}"));
    const callback = callbackUrl();
    if (!active.enabled || !callback) throw new Error("TorobPay disabled");
    callback.searchParams.set("id", item.id);
    callback.searchParams.set("token", torobpayCallbackToken(item));
    const { rows } = await db().query<{ id: string; product_id: string; category: string | null }>(`
      SELECT o.id, o.product_id, c.name AS category FROM offers o JOIN products p ON p.id=o.product_id
      LEFT JOIN categories c ON c.id=p.category_id WHERE o.id=ANY($1::text[])`, [item.quote.items.map(line => line.id)]);
    const offers = new Map(rows.map(row => [row.id, row]));
    const { rows: [account] } = await db().query<{ mobile: string }>("SELECT mobile FROM customers WHERE id=$1", [item.customer_id]);
    const { customer, quote } = item;
    const cartItems = quote.items.map(line => {
      const offer = offers.get(line.id);
      if (!offer) throw new Error("TorobPay cart item unavailable");
      return {
        id: line.id, product_id: offer.product_id, category: offer.category ?? "",
        page_url: new URL(productUrl(offer.product_id, line.id), callback).href,
        name: [line.title, line.variant].filter(Boolean).join(" / "), count: line.quantity, amount: line.price * 10,
      };
    });
    const result = await paymentRequest(await torobpayAccessToken(active), "token", {
      amount: item.amount, transactionId: item.id, paymentMethodTypeDto: "INSTALLMENT", returnURL: callback.href,
      mobile: `+98${customer.mobile.slice(1)}`, registration_phone_number: account?.mobile ?? "",
      customer_full_name: customer.name, province: customer.province, city: customer.city,
      address: customer.address, postalCode: customer.postalCode, discountAmount: (quote.discount?.amount ?? 0) * 10,
      cartList: [{
        cartId: item.id, cartItems, totalAmount: item.amount, shippingAmount: quote.shipping * 10,
        isShipmentIncluded: quote.shipping > 0, taxAmount: 0, isTaxIncluded: false,
      }],
    });
    if (!result.successful) return settle(item.id, "failed", "ترب‌پی ریکوئست پرداخت را نپذیرفت.", null, item);
    const ticket = paymentTicket.parse(result.response);
    checkTransaction(ticket, item);
    const redirect = new URL(ticket.paymentPageUrl);
    if (redirect.protocol !== "https:" || (redirect.hostname !== "torobpay.com" && !redirect.hostname.endsWith(".torobpay.com"))
      || redirect.username || redirect.password || redirect.port) throw new Error("Invalid TorobPay redirect");
    await db().query(`UPDATE orders SET authority=$1,payment_redirect=$2,message=NULL WHERE id=$3
      AND payment_provider='torobpay' AND status='pending' AND authority IS NULL AND request_started=$4`,
    [ticket.paymentToken, redirect.href, item.id, item.request_started]);
    return (await order(item.id))!;
  } catch {
    return settle(item.id, "failed", "نشانی پرداخت ترب‌پی دریافت نشد. ثبت سفارش را دوباره انجام دهید.", null, item);
  }
}

export function verifyTorobpay(item: Order, returnedState?: string) {
  const ticket = item.authority;
  if (!ticket) return Promise.resolve(item);
  return settlePayment(item, async (current, client) => {
    const review = { status: "review", note: "وضعیت پرداخت ترب‌پی نیاز به بررسی دوباره دارد." } as const;
    try {
      const credentials = torobpayCredentials.parse(JSON.parse(await readCredential("torobpay", client) ?? "{}"));
      const access = await torobpayAccessToken(credentials);
      const status = await paymentRequest(access, "status", {}, ticket);
      if (!status.successful) return review;
      const details = transactionData.parse(status.response);
      checkTransaction(details, current);
      if (details.status === "REVERT" || details.status === "CANCEL" || details.status === "FAILED") {
        return { status: "failed", note: "ترب‌پی اعلام کرد پرداخت انجام نشده یا برگشت خورده است." };
      }
      const paid = (reference?: string) => ({
        status: "paid" as const, note: "پرداخت ترب‌پی تسویه شد.", reference: reference || current.id,
      });
      if (details.status === "SETTLE") return paid(details.referenceNumber);
      if (details.status === "PENDING") {
        const verified = await paymentRequest(access, "verify", { paymentToken: ticket });
        if (!verified.successful) return current.status === "pending" && returnedState === undefined
          ? { status: "pending", note: "در انتظار پرداخت ترب‌پی." } : review;
        checkTransaction(transactionData.parse(verified.response ?? {}), current);
      } else if (details.status !== "VERIFY") {
        return review;
      }
      const settled = await paymentRequest(access, "settle", { paymentToken: ticket });
      if (!settled.successful) return review;
      const confirmed = transactionData.parse(settled.response ?? {});
      checkTransaction(confirmed, current);
      return paid(confirmed.referenceNumber ?? details.referenceNumber);
    } catch {
      return review;
    }
  });
}
