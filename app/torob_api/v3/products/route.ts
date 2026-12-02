import { authenticated, torobProducts, torobRequest } from "@/lib/torob";

export async function POST(request: Request) {
  if (!authenticated(request.headers)) return Response.json({ error: "Unauthorized" },{ status: 401 });
  const parsed = torobRequest.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid product query" },{ status: 400 });
  return Response.json(await torobProducts(parsed.data),{ headers: { "Cache-Control": "no-store" } });
}
