import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { parseProductPage } from "@/lib/catalog";

export default async function LegacyTorobSettings({ searchParams }: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  await requireAdmin();
  const page = parseProductPage((await searchParams).page);
  redirect(page === 1 ? "/admin/settings/connections" : `/admin/settings/connections?page=${page}`);
}
