import { smsTemplate } from "./sms-settings";
import { readCredential } from "./integration-settings";

export { digits, mobileNumber } from "./contact";

type Parameters = { name: string; value: string }[];

export class SmsDeliveryError extends Error {}

async function smsApiKey() {
  const apiKey = await readCredential("sms");
  if (!apiKey) throw new SmsDeliveryError("کلید پیامک تنظیم نشده است.");
  return apiKey;
}

async function deliverTemplate(apiKey: string, mobile: string, templateId: number, parameters: Parameters) {
  const response = await fetch("https://api.sms.ir/v1/send/verify", {
    method: "POST", headers: { "Content-Type": "application/json", "X-API-KEY": apiKey },
    body: JSON.stringify({ mobile, templateId, parameters }),
    signal: AbortSignal.timeout(10000), cache: "no-store",
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.status !== 1) {
    const status = Number.isInteger(result?.status) ? `، کد سرویس ${result.status}` : "";
    throw new SmsDeliveryError(`سرویس ارسال را نپذیرفت (HTTP ${response.status}${status}).`);
  }
}

export async function sendTemplate(mobile: string, templateId: number, parameters: Parameters) {
  await deliverTemplate(await smsApiKey(), mobile, templateId, parameters);
}

export async function sendCode(mobile: string, code: string) {
  const { templateId, parameter } = await smsTemplate("login");
  if (!Number.isSafeInteger(templateId) || templateId <= 0) throw new Error("قالب پیامک تنظیم نشده است.");
  const apiKey = await smsApiKey();
  try {
    await deliverTemplate(apiKey, mobile, templateId, [{ name: parameter, value: code }]);
  } catch {
    throw new Error("ارسال کد انجام نشد. کمی بعد دوباره تلاش کنید.");
  }
}
