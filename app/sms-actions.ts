"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { digits, mobileNumber } from "@/lib/contact";
import { sendTemplate, SmsDeliveryError } from "@/lib/sms";
import { recordSmsTest, saveSmsTemplate, smsEvents, type SmsEvent } from "@/lib/sms-settings";

export async function submitSmsTemplate(event: SmsEvent, _previous: {text: string; error?: boolean}, form: FormData) {
  await requireAdmin();
  const intent = form.get("intent");
  if (!smsEvents.includes(event) || (intent !== "test" && intent !== "save")) return { text: "عملیات نامعتبر است.", error: true };
  const id = digits(String(form.get("templateId") ?? "")).trim();
  const templateId = Number(id);
  const parameter = String(form.get("parameter") ?? "").trim();
  if (!/^\d+$/.test(id) || !Number.isSafeInteger(templateId) || templateId < 1) return { text: "شناسهٔ قالب باید عدد صحیح مثبت باشد.", error: true };
  if (!parameter || parameter.length > 100 || /\s/.test(parameter)) return { text: "نام پارامتر را بدون فاصله، مطابق قالب سرویس وارد کنید.", error: true };

  if (intent === "save") {
    await saveSmsTemplate(event, { templateId, parameter, enabled: form.get("enabled") === "on" });
    revalidatePath("/admin/settings/sms");
    return { text: "تنظیمات قالب ذخیره شد." };
  }

  let mobile: string;
  try { mobile = mobileNumber(String(form.get("mobile") ?? "").trim()); }
  catch { return { text: "شمارهٔ تست باید ۱۱ رقم باشد و با ۰۹ شروع شود.", error: true }; }

  const sample = { login: "123456", confirm: " شماره سفارش: 12345678", ship: "12345678901234567890" };
  let accepted = false;
  let message = "سرویس، ارسال تستی را پذیرفت.";
  try {
    await sendTemplate(mobile, templateId, [{ name: parameter, value: sample[event] }]);
    accepted = true;
  } catch (error) {
    message = error instanceof SmsDeliveryError ? error.message : "ارتباط با سرویس پیامک برقرار نشد.";
  }
  await recordSmsTest({ at: new Date().toISOString(), event, accepted, message });
  revalidatePath("/admin/settings/sms");
  return { text: message, error: !accepted };
}
