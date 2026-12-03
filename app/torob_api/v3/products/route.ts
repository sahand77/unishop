import { authenticated, torobProducts, torobRequest } from "@/lib/torob";
import { torobSettings } from "@/lib/torob-settings";

export async function POST(request: Request) {
  if (!authenticated(request.headers)) return Response.json({ error: "Unauthorized" },{ status: 401 });
  if (!(await torobSettings()).enabled) {
    return Response.json({ error: "Torob sync is disabled" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  const parsed = torobRequest.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid product query" },{ status: 400 });
  return Response.json(await torobProducts(parsed.data),{ headers: { "Cache-Control": "no-store" } });
}
