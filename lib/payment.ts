import type { PoolClient } from "pg";
import { randomUUID } from "node:crypto";
import { db } from "./db";
import { order, reopenPayment, settle, settlePayment, type Mode, type Order } from "./checkout";
import { isZarinpalEnabled, readCredential } from "./integration-settings";
import { readStoreName } from "./store-settings";
import { startDigipay, verifyDigipay } from "./digipay";
import { startTorobpay, verifyTorobpay } from "./torobpay";
import { startZibal, verifyZibal, zibalPaymentUrl } from "./zibal";

export function paymentMode(): Mode {
  const mode = process.env.PAYMENT_MODE || "sandbox";
  if (mode !== "sandbox" && mode !== "live" && mode !== "simulator") {
    throw new Error("حالت درگاه پرداخت معتبر نیست.");
  }
  return mode;
}

function origin(mode: Mode) {
  const url = new URL(process.env.APP_URL || "http://127.0.0.1:3000");
  if (mode === "live" && (url.protocol !== "https:" || url.hostname === "localhost" || url.hostname === "127.0.0.1")) {
    throw new Error("برای پرداخت واقعی، نشانی بازگشت HTTPS پذیرنده را تنظیم کنید.");
  }
  return url.origin;
}

const defaultSandboxMerchant = "00000000-0000-4000-8000-000000000000";

export async function validateGateway(mode: Mode, savedMerchant?: string | null, client?: PoolClient) {
  const callbackOrigin = origin(mode);
  const merchantId = savedMerchant ?? (mode === "live" ? await readCredential("zarinpal", client)
    : mode === "sandbox" ? process.env.ZARINPAL_SANDBOX_MERCHANT_ID ?? defaultSandboxMerchant : null);
  if (mode !== "simulator" && !merchantId) throw new Error("شناسهٔ پذیرندهٔ درگاه تنظیم نشده است.");
  return { callbackOrigin, merchantId: merchantId ?? null };
}

const sandbox = "https://sandbox.zarinpal.com";
const callbackPath = "/payment/return";
export const receiptPath = (item: Order) => `/orders/${item.id}?token=${item.secret}`;

export function gatewayLink(item: Order) {
  if (item.payment_provider === "torobpay") {
    return (item.status === "pending" && item.payment_redirect) || receiptPath(item);
  }
  if (item.payment_provider === "digipay") return item.payment_redirect ?? receiptPath(item);
  if (item.payment_provider === "zibal") {
    return item.status === "pending" && item.authority ? zibalPaymentUrl(item.authority) : receiptPath(item);
  }
  if (!item.authority) return receiptPath(item);
  if (item.mode === "simulator") return `/payment/simulator/${item.id}?token=${item.secret}`;
  const gateway = item.mode === "sandbox" ? sandbox : "https://payment.zarinpal.com";
  return `${gateway}/pg/StartPay/${encodeURIComponent(item.authority)}`;
}

type GatewayPayload = { code?: number; authority?: string; ref_id?: string | number; status?: string };
async function call(mode: Mode, merchantId: string | null, endpoint: "request" | "verify" | "inquiry", fields: Record<string, string | number>) {
  const host = mode === "sandbox" ? sandbox
    : endpoint === "inquiry" ? "https://payment.zarinpal.com" : "https://api.zarinpal.com";
  const response = await fetch(`${host}/pg/v4/payment/${endpoint}.json`, {
    method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ merchant_id: merchantId, ...fields }),
    signal: AbortSignal.timeout(12000), cache: "no-store",
  });
  if (response.status >= 500 || response.status === 429) throw new Error("درگاه در دسترس نیست.");
  const result = await response.json() as { data?: GatewayPayload; errors?: GatewayPayload };
  const code = result.data?.code ?? result.errors?.code;
  if (typeof code !== "number") throw new Error("پاسخ درگاه قابل خواندن نیست.");
  return { ...result.data, code };
}

export async function initiate(item: Order) {
  if (item.payment_provider === "torobpay") return startTorobpay(item);
  if (item.payment_provider === "digipay") return startDigipay(item);
  if (item.payment_provider === "zibal") return startZibal(item);
  const finish = (status: Order["status"], note: string, reference: string | null = null) =>
    settle(item.id, status, note, reference, item);
  try {
    if (!await isZarinpalEnabled()) return finish("failed", "درگاه زرین‌پال غیرفعال است.");
    const { callbackOrigin, merchantId } = await validateGateway(item.mode);
    const callback = new URL(callbackPath, callbackOrigin);
    callback.searchParams.set("id",item.id);
    callback.searchParams.set("token",item.secret);
    const response = item.mode === "simulator"
      ? { code: 100, authority: `sim-${randomUUID()}` }
      : await call(item.mode,merchantId,"request",{ amount: item.amount, currency: "IRR",
          callback_url: callback.href, description: `سفارش ${await readStoreName()} ${item.id.slice(0,8)}` });
    if (response.code !== 100) return finish("failed",`درگاه درخواست را نپذیرفت. کد ${response.code}`);
    if (!response.authority || !/^[A-Za-z0-9-]{1,100}$/.test(response.authority)) {
      throw new Error("شناسهٔ معتبر پرداخت دریافت نشد.");
    }
    await db().query("UPDATE orders SET authority=$1,merchant_id=$2,message=NULL WHERE id=$3 AND status='pending' AND authority IS NULL AND request_started=$4",
      [response.authority,merchantId,item.id,item.request_started]);
    return (await order(item.id))!;
  } catch {
    return finish("review","درخواست پرداخت بی‌پاسخ ماند. از پنل دوباره بررسی کنید.");
  }
}

async function merchantForOrder(item: Order, client?: PoolClient) {
  // Existing live payments were initiated with the environment merchant ID.
  const savedMerchant = item.merchant_id ?? (item.mode === "live" ? process.env.ZARINPAL_MERCHANT_ID || undefined : undefined);
  return (await validateGateway(item.mode, savedMerchant, client)).merchantId;
}

async function inquireLivePayment(item: Order, authority: string) {
  if (item.status !== "pending" && item.status !== "review") return (await order(item.id))!;
  const finish = (status: Order["status"], note: string) => settle(item.id, status, note, null, item);
  let result;
  try {
    result = await call("live", await merchantForOrder(item), "inquiry", { authority });
  } catch {
    return finish("review", "استعلام وضعیت پرداخت از زرین‌پال انجام نشد. دوباره بررسی کنید.");
  }
  if (result.code !== 100) return finish("review", `استعلام وضعیت پرداخت ناموفق بود. کد ${result.code}`);
  switch (result.status) {
    case "PAID":
    case "VERIFIED":
      return verify(item);
    case "FAILED":
      return finish("failed", "زرین‌پال اعلام کرد پرداخت تکمیل نشده است.");
    case "REVERSED":
      return finish("failed", "زرین‌پال اعلام کرد وجه پرداخت به خریدار برگشته است.");
    case "IN_BANK":
      return finish("review", "پرداخت در درگاه بانکی هنوز تعیین تکلیف نشده است.");
    default:
      return finish("review", "وضعیت پرداخت در پاسخ زرین‌پال مشخص نیست.");
  }
}

export async function recheck(item: Order) {
  if (item.payment_provider === "torobpay") return verifyTorobpay(item);
  if (item.payment_provider === "digipay") return verifyDigipay(item);
  if (item.authority) return item.payment_provider === "zarinpal" && item.mode === "live"
    ? inquireLivePayment(item, item.authority) : verify(item);
  const now = Date.now();
  const claimed = await db().query(`UPDATE orders SET status='pending',request_started=$1 WHERE id=$2 AND authority IS NULL
    AND (status='review' OR (status='pending' AND request_started<=$3))`,[now,item.id,now-30_000]);
  return claimed.rowCount ? initiate({ ...item, request_started: now }) : (await order(item.id))!;
}

export async function verify(item: Order, returnedStatus?: string) {
  if (item.payment_provider === "torobpay") return verifyTorobpay(item, returnedStatus);
  if (item.payment_provider === "digipay") return verifyDigipay(item);
  if (item.payment_provider === "zibal") return verifyZibal(item);
  if (!item.authority) return (await order(item.id))!;
  const authority = item.authority;
  return settlePayment(item, async (current, client) => {
    if (current.mode === "simulator") {
      if (returnedStatus === "OK") return { status: "paid", note: "پرداخت شبیه‌سازی شد.", reference: `TEST-${current.id.slice(0,8)}` };
      if (returnedStatus === "NOK") return { status: "canceled", note: "سفارش پس از لغو پرداخت شبیه‌سازی‌شده لغو شد." };
      return { status: "review", note: "در انتظار انتخاب نتیجه در درگاه شبیه‌ساز." };
    }
    try {
      const result = await call(current.mode, await merchantForOrder(current, client), "verify", { amount: current.amount, authority });
      if (result.code === 100 || result.code === 101) {
        return { status: "paid", note: "پرداخت تأیید شد.", reference: result.ref_id == null ? null : String(result.ref_id) };
      }
      if (result.code === -51 && returnedStatus === "NOK") {
        return { status: "canceled", note: "سفارش پس از لغو پرداخت لغو شد." };
      }
      return { status: "review", note: `تأیید قطعی دریافت نشد. کد ${result.code}` };
    } catch {
      return { status: "review", note: "ارتباط با درگاه برقرار نشد. دوباره بررسی کنید." };
    }
  });
}
export async function resumePayment(item: Order) {
  if (item.status === "paid" || item.status === "canceled" || item.fulfillment_status === "canceled") return item;
  if (item.payment_provider === "torobpay") return verifyTorobpay(item);
  if (item.payment_provider === "digipay") return verifyDigipay(item);
  const checked = item.status === "failed" ? item
    : item.authority ? await verify(item) : await recheck(item);
  if (checked.status === "failed") {
    const reopened = await reopenPayment(checked.id);
    return reopened ? initiate(reopened) : (await order(checked.id))!;
  }
  return checked;
}
