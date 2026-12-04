import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";

export default async function Settings() {
  await requireAdmin();
  redirect("/admin/settings/store");
}
