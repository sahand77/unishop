import { storeLogo } from "@/lib/store-settings";

export const dynamic = "force-dynamic";

export async function GET() {
  const logo = await storeLogo();
  return new Response(null, {
    status: 307,
    headers: {
      Location: logo || "/apple-icon.png",
      "Cache-Control": "no-store",
    },
  });
}
