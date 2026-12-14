import { currentCustomer } from "@/lib/customer-auth";
import { cartSnapshotSchema, saveCartSnapshot } from "@/lib/shopping-carts";

const maxBytes = 60_000;

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  const expected = new URL(process.env.APP_URL || request.url).origin;
  const fetchSite = request.headers.get("sec-fetch-site");
  if (!origin || (fetchSite ? fetchSite !== "same-origin" : origin !== expected)) {
    return new Response(null, { status: 403 });
  }
  if (!request.body || request.headers.get("content-type") !== "application/json") {
    return new Response(null, { status: 415 });
  }
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let body = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return new Response(null, { status: 413 });
    }
    body += decoder.decode(value, { stream: true });
  }

  let input: unknown;
  try { input = JSON.parse(body + decoder.decode()); }
  catch { return new Response(null, { status: 400 }); }
  const snapshot = cartSnapshotSchema.safeParse(input);
  if (!snapshot.success) return new Response(null, { status: 400 });
  const customer = await currentCustomer();
  if (snapshot.data.customerId !== (customer?.id ?? null)) return new Response(null, { status: 409 });

  await saveCartSnapshot(snapshot.data);
  return new Response(null, { status: 204 });
}
