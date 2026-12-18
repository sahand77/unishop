import { order } from "@/lib/checkout";
import { receiptPath } from "@/lib/payment";
import { verifyZibal, zibalCallbackToken } from "@/lib/zibal";

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const item = await order(query.get("id") ?? "");
  const returnedOrderId = query.get("orderId");
  if (!item || item.payment_provider !== "zibal" || !item.authority || item.authority !== query.get("trackId")
    || query.get("token") !== zibalCallbackToken(item) || (returnedOrderId !== null && returnedOrderId !== item.id)) {
    return new Response("نشانی بازگشت پرداخت معتبر نیست.", { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  const result = await verifyZibal(item);
  return new Response(null, { status: 303, headers: {
    Location: receiptPath(result), "Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
  } });
}
