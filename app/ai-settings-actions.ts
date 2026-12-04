"use server";

import { revalidatePath } from "next/cache";
import { AiConnectionError, testAiConnection } from "@/lib/ai-connection";
import { aiSettingsInput, saveAiSettings, testCredential } from "@/lib/ai-settings";
import { requireAdmin } from "@/lib/auth";

type Feedback = { text: string; error?: boolean };

export async function submitAiSettings(_previous: Feedback, form: FormData): Promise<Feedback> {
  await requireAdmin();
  const intent = form.get("intent") ?? "save";
  if (intent !== "save" && intent !== "test") return { text: "عملیات نامعتبر است.", error: true };

  const parsed = aiSettingsInput.safeParse({
    endpoint: form.get("endpoint"),
    model: form.get("model"),
    apiKey: form.get("apiKey") ?? "",
    removeKey: form.get("removeKey") === "on",
  });
  if (!parsed.success) return { text: parsed.error.issues[0].message, error: true };
  if (parsed.data.removeKey && parsed.data.apiKey) {
    return { text: "برای جایگزینی کلید، گزینهٔ حذف کلید را بردارید.", error: true };
  }

  if (intent === "save") {
    try {
      await saveAiSettings(parsed.data);
    } catch {
      return { text: "ذخیرهٔ تنظیمات هوش مصنوعی انجام نشد.", error: true };
    }
    revalidatePath("/admin/settings/connections");
    return { text: "تنظیمات هوش مصنوعی ذخیره شد." };
  }

  try {
    const apiKey = await testCredential(parsed.data);
    await testAiConnection(parsed.data.endpoint, parsed.data.model, apiKey);
    return { text: "اتصال برقرار شد و مدل به پیام تست پاسخ داد." };
  } catch (error) {
    return {
      text: error instanceof AiConnectionError ? error.message : "ارتباط با سرویس هوش مصنوعی برقرار نشد یا زمان پاسخ‌گویی به پایان رسید.",
      error: true,
    };
  }
}
