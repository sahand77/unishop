import type { PoolClient } from "pg";
import { createHash, createHmac } from "node:crypto";
import { z } from "zod";
import { db } from "./db";
import { order, settle, settlePayment, type Order } from "./checkout";
import { readCredential } from "./integration-settings";

const api = "https://api.mydigipay.com/digipay/api/";
const bnplType = 13;
const settingsSchema = z.object({
  clientId: z.string().min(1), clientSecret: z.string().min(1),
  username: z.string().min(1), password: z.string().min(1), enabled: z.literal(true),
});
type Settings = z.infer<typeof settingsSchema>;

async function settings() {
  const raw = await readCredential("digipay");
  return raw ? settingsSchema.safeParse(JSON.parse(raw)).data : undefined;
}

export async function digipayStatus() {
  const configured = await settings().catch(() => undefined);
  if (!configured) return "disabled";
  return process.env.APP_URL?.startsWith("https://") ? "ready" : "requires_https";
}

export function digipayCallbackToken(item: Order) {
  return createHmac("sha256", item.secret).update("digipay-callback").digest("hex");
}

async function post(path: string, body: BodyInit, headers: HeadersInit) {
  const response = await fetch(new URL(path, api), {
    method: "POST", body, headers, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("ارتباط با وب‌سرویس دیجی‌پی انجام نشد.");
  return await response.json() as unknown;
}

// Existing transactions still need verification when the checkout option is turned off.
async function call(path: string, body: object, active?: Settings, client?: PoolClient) {
  const raw = active ?? JSON.parse(await readCredential("digipay", client) ?? "{}");
  const credential = settingsSchema.omit({ enabled: true }).parse(raw);
  const form = new FormData();
  form.set("grant_type", "password");
  form.set("username", credential.username);
  form.set("password", credential.password);
  const basic = Buffer.from(`${credential.clientId}:${credential.clientSecret}`).toString("base64");
  const { access_token } = z.object({ access_token: z.string().min(1) }).parse(
    await post("oauth/token", form, { Authorization: `Basic ${basic}` }),
  );
  return post(path, JSON.stringify(body), {
    Authorization: `Bearer ${access_token}`, Accept: "application/json",
    "Content-Type": "application/json; charset=UTF-8", Agent: "WEB", "Digipay-Version": "2026-12-04",
  });
}

const resultSchema = z.object({ status: z.number() });
const ticketSchema = z.object({
  result: resultSchema, ticket: z.string().min(1).max(512).optional(), redirectUrl: z.url().optional(),
});
const verifySchema = z.object({
  result: resultSchema, providerId: z.string(), trackingCode: z.string(), amount: z.number().int(), paymentGateway: z.literal(10),
});

export async function startDigipay(item: Order) {
  try {
    const active = await settings();
    const callback = new URL("/payment/digipay/return", process.env.APP_URL);
    if (!active || callback.protocol !== "https:") throw new Error("درگاه دیجی‌پی فعال نیست.");
    callback.searchParams.set("id", item.id);
    callback.searchParams.set("token", digipayCallbackToken(item));
    const ticket = ticketSchema.parse(await call("tickets/business?type=11", {
      amount: item.amount, cellNumber: item.customer.mobile, providerId: item.id, callbackUrl: callback.href,
      basketDetailsDto: {
        basketId: createHash("sha256").update(item.id).digest("base64url").slice(0, 30),
        items: item.quote.items.map(line => ({
          productCode: line.id, brand: "unknown", productType: 2, count: line.quantity,
        })),
      },
    }, active));
    if (ticket.result.status !== 0) return settle(item.id, "failed", "دیجی‌پی درخواست پرداخت را نپذیرفت.", null, item);
    if (!ticket.ticket || !ticket.redirectUrl) throw new Error("تیکت دیجی‌پی ناقص است.");
    const redirect = new URL(ticket.redirectUrl);
    if (redirect.protocol !== "https:" || (redirect.hostname !== "mydigipay.com" && !redirect.hostname.endsWith(".mydigipay.com"))
      || redirect.username || redirect.password || redirect.port) throw new Error("نشانی دیجی‌پی معتبر نیست.");
    await db().query(`UPDATE orders SET authority=$1,payment_redirect=$2,message=NULL WHERE id=$3
      AND payment_provider='digipay' AND status='pending' AND authority IS NULL AND request_started=$4`,
    [ticket.ticket, redirect.href, item.id, item.request_started]);
    return (await order(item.id))!;
  } catch {
    return settle(item.id, "review", "شروع پرداخت دیجی‌پی به بررسی نیاز دارد.", null, item);
  }
}

export async function verifyDigipay(item: Order) {
  const trackingCode = item.payment_tracking;
  if (!trackingCode || !["pending", "review"].includes(item.status)) return item;
  return settlePayment(item, async (current, client) => {
    try {
      const result = verifySchema.parse(await call(`purchases/verify?type=${bnplType}`, { providerId: current.id, trackingCode }, undefined, client));
      if (result.result.status !== 0 || result.providerId !== current.id || result.trackingCode !== trackingCode || result.amount !== current.amount) {
        throw new Error("پاسخ تأیید با سفارش مطابقت ندارد.");
      }
      return { status: "paid", note: "پرداخت دیجی‌پی تأیید شد.", reference: trackingCode, tracking: trackingCode };
    } catch {
      return { status: "review", note: "تأیید پرداخت دیجی‌پی به بررسی نیاز دارد.", tracking: trackingCode };
    }
  });
}

export async function receiveDigipay(item: Order, fields: Record<string, unknown>) {
  if (!item.authority || !["pending", "review"].includes(item.status)) return item;
  if (fields.providerId !== item.id || String(fields.amount) !== String(item.amount) || String(fields.type) !== String(bnplType)) {
    return item;
  }
  if (fields.result === "FAILURE") {
    return settlePayment(item, current => current.payment_tracking
      ? { status: "review", note: current.message ?? "تأیید پرداخت دیجی‌پی به بررسی نیاز دارد." }
      : { status: "failed", note: "دیجی‌پی اعلام کرد پرداخت ناموفق بود." });
  }
  const trackingCode = fields.trackingCode;
  if (fields.result !== "SUCCESS" || typeof trackingCode !== "string" || !/^[0-9]{1,100}$/.test(trackingCode)) {
    return item;
  }
  return verifyDigipay({ ...item, payment_tracking: trackingCode });
}

export async function reportDigipayDelivery(item: Order) {
  if (item.payment_provider !== "digipay" || item.status !== "paid" || item.fulfillment_status !== "shipped" || !item.reference) return false;
  if (item.payment_delivered) return true;
  const response = z.object({ result: resultSchema }).parse(await call(`purchases/deliver?type=${bnplType}`, {
    trackingCode: item.reference, deliveryDate: Date.now(), invoiceNumber: item.id,
    products: item.quote.items.map(line => [line.title, line.variant].filter(Boolean).join(" ")),
  }));
  if (response.result.status !== 0) return false;
  await db().query("UPDATE orders SET payment_delivered=true WHERE id=$1", [item.id]);
  return true;
}
