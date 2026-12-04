"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { saveTorobSettings } from "@/lib/torob-settings";

export async function submitTorobSettings(_previous: { text: string; error?: boolean }, form: FormData) {
  await requireAdmin();
  const token = String(form.get("token") ?? "").trim();
  const enabled = form.get("enabled") === "on";
  const removeToken = form.get("removeToken") === "on";
  if (token && !/^[!-~]{1,4096}$/.test(token)) {
    return { text: "توکن وبهوک را بدون فاصله و مطابق مقدار دریافتی از ترب وارد کنید.", error: true };
  }
  if (removeToken && (token || enabled)) {
    return { text: "برای حذف توکن، همگام‌سازی را غیرفعال کنید و کادر توکن جدید را خالی بگذارید.", error: true };
  }
  try {
    if (!await saveTorobSettings(enabled, token, removeToken)) {
      return { text: "برای فعال‌سازی همگام‌سازی، توکن وبهوک ترب را وارد کنید.", error: true };
    }
  } catch {
    return { text: "تنظیمات ترب ذخیره نشد. دوباره تلاش کنید.", error: true };
  }
  revalidatePath("/admin/settings/connections");
  return { text: "تنظیمات ترب ذخیره شد." };
}
