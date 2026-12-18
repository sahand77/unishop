import { createHmac } from "node:crypto";
import { z } from "zod";
import { order, settle, settlePayment, type Order } from "./checkout";
import { db } from "./db";
import { decryptIntegrationSecret, encryptIntegrationSecret, readCredential } from "./integration-settings";

const gateway = "https://gateway.zibal.ir";
const trackIdSchema = z.int().positive();
const responseSchema = z.object({
  result: z.int(),
  trackId: trackIdSchema.optional(),
  status: z.int().nullish(),
  amount: z.int().nonnegative().nullish(),
  orderId: z.string().nullish(),
  refNumber: z.union([z.int().nonnegative(), z.string().regex(/^\d{1,40}$/)]).nullish(),
});

export const zibalMerchant = z.string().trim().regex(/^[!-~]{1,256}$/).refine(value => value.toLowerCase() !== "zibal");
const settingsSchema = z.object({ merchant: zibalMerchant, enabled: z.boolean() });

export async function readZibalSettings() {
  const raw = await readCredential("zibal");
  return raw ? settingsSchema.parse(JSON.parse(raw)) : undefined;
}

function callbackUrl() {
  const url = new URL("/payment/zibal/return", process.env.APP_URL ?? "http://127.0.0.1:3000");
  return url.protocol === "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ? url : undefined;
}

export async function zibalStatus() {
  try {
    if (!(await readZibalSettings())?.enabled) return "disabled";
    return callbackUrl() ? "ready" : "requires_https";
  } catch {
    return "disabled";
  }
}

export function zibalCallbackToken(item: Order) {
  return createHmac("sha256", item.secret).update("zibal-callback").digest("hex");
}

export function zibalPaymentUrl(trackId: string) {
  return `${gateway}/start/${encodeURIComponent(trackId)}`;
}

async function call(endpoint: "request" | "verify" | "inquiry", merchant: string, fields: object) {
  const response = await fetch(`${gateway}/v1/${endpoint}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ merchant, ...fields }),
    redirect: "error", cache: "no-store", signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error("Zibal unavailable");
  return responseSchema.parse(await response.json());
}

export async function startZibal(item: Order) {
  const finish = (status: "failed" | "review", note: string) => settle(item.id, status, note, null, item);
  try {
    const settings = await readZibalSettings();
    const callback = callbackUrl();
    if (!settings?.enabled || !callback) return finish("failed", "درگاه زیبال برای پرداخت فعال نیست.");
    callback.searchParams.set("id", item.id);
    callback.searchParams.set("token", zibalCallbackToken(item));
    const merchant = await encryptIntegrationSecret(settings.merchant);
    const result = await call("request", settings.merchant, {
      amount: item.amount, callbackUrl: callback.href, orderId: item.id,
      description: `سفارش ${item.id.slice(0, 8)}`,
    });
    if (result.result !== 100) return finish("failed", `زیبال ریکوئست پرداخت را نپذیرفت. کد ${result.result}`);
    if (!result.trackId) throw new Error("Zibal trackId missing");
    await db().query(`UPDATE orders SET authority=$1,merchant_id=$2,message=NULL WHERE id=$3
      AND payment_provider='zibal' AND status='pending' AND authority IS NULL AND request_started=$4`,
    [String(result.trackId), merchant, item.id, item.request_started]);
    return (await order(item.id))!;
  } catch {
    return finish("review", "نشانی پرداخت زیبال دریافت نشد. دوباره تلاش کنید.");
  }
}

const failedStatuses = new Set([3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 15, 18, 21]);

export function verifyZibal(item: Order) {
  if (!item.authority) return Promise.resolve(item);
  return settlePayment(item, async current => {
    const review = { status: "review", note: "وضعیت پرداخت زیبال نیاز به بررسی دوباره دارد." } as const;
    try {
      if (!current.merchant_id) return review;
      const merchant = await decryptIntegrationSecret(current.merchant_id);
      const trackId = trackIdSchema.parse(Number(current.authority));
      let result = await call("verify", merchant, { trackId }).catch(() => undefined);
      // Inquiry can recover the verified transaction even if Verify returned an HTTP error.
      if (!result || result.result === 201 || result.result === 202) result = await call("inquiry", merchant, { trackId });
      if (result.result !== 100) return review;
      if (result.amount !== current.amount || result.orderId !== current.id) {
        return { status: "review", note: "مبلغ یا شناسهٔ سفارش با پاسخ زیبال مطابقت ندارد." };
      }
      if (result.status === 1) {
        const reference = String(result.refNumber ?? "");
        return { status: "paid", note: "پرداخت زیبال تأیید شد.", reference: /[1-9]/.test(reference) ? reference : String(trackId) };
      }
      if (result.status === -1) return { status: "pending", note: "زیبال در انتظار پرداخت است." };
      if (result.status != null && failedStatuses.has(result.status)) {
        return { status: "failed", note: "زیبال اعلام کرد پرداخت انجام نشده یا برگشت خورده است." };
      }
      return review;
    } catch {
      return review;
    }
  });
}
