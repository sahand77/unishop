import { order } from "@/lib/checkout";
import { digipayCallbackToken, receiveDigipay } from "@/lib/digipay";
import { receiptPath } from "@/lib/payment";

async function callback(request: Request) {
  const query = new URL(request.url).searchParams;
  const item = await order(query.get("id") ?? "");
  if (!item || item.payment_provider !== "digipay" || query.get("token") !== digipayCallbackToken(item)) {
    return new Response("نشانی بازگشت پرداخت معتبر نیست.", { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  let fields: Record<string, unknown> = Object.fromEntries(query);
  if (request.method === "POST") {
    try {
      if (request.headers.get("content-type")?.includes("application/json")) {
        const body: unknown = await request.json();
        if (body && typeof body === "object" && !Array.isArray(body)) fields = { ...fields, ...body };
      } else {
        fields = { ...fields, ...Object.fromEntries(await request.formData()) };
      }
    } catch {
      return new Response("پاسخ دیجی‌پی قابل خواندن نیست.", { status: 400 });
    }
  }
  const result = await receiveDigipay(item, fields);
  return new Response(null, { status: 303, headers: {
    Location: receiptPath(result), "Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
  } });
}

export const GET = callback;
export const POST = callback;
