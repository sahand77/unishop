import { order } from "@/lib/checkout";
import { receiptPath } from "@/lib/payment";
import { torobpayCallbackToken, verifyTorobpay } from "@/lib/torobpay";

async function callback(request: Request) {
  const query = new URL(request.url).searchParams;
  const item = await order(query.get("id") ?? "");
  if (!item || item.payment_provider !== "torobpay" || !item.authority || query.get("token") !== torobpayCallbackToken(item)) {
    return new Response("نشانی بازگشت پرداخت معتبر نیست.", { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  let state: string | undefined;
  if (request.method === "POST") {
    try {
      const body = await request.formData();
      const transactionId = body.get("transactionId") ?? query.get("transactionId");
      if (transactionId && transactionId !== item.id) return new Response("شناسهٔ تراکنش معتبر نیست.", { status: 400 });
      state = String(body.get("state") ?? "");
    } catch {
      return new Response("پاسخ ترب‌پی قابل خواندن نیست.", { status: 400 });
    }
  }
  const result = await verifyTorobpay(item, state);
  return new Response(null, { status: 303, headers: {
    Location: receiptPath(result), "Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
  } });
}

export const GET = callback;
export const POST = callback;
