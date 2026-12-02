import { db } from "./db";

export const smsEvents = ["login", "confirm", "ship"] as const;
export type SmsEvent = typeof smsEvents[number];
export type SmsTemplate = { templateId: number; parameter: string; enabled: boolean };
export type SmsTestResult = { at: string; event: SmsEvent; accepted: boolean; message: string };

async function readSetting<T>(key: string): Promise<T | undefined> {
  const { rows: [row] } = await db().query<{value: string}>("SELECT value FROM store_settings WHERE key=$1", [key]);
  return row && JSON.parse(row.value);
}

async function writeSetting(key: string, value: SmsTemplate | SmsTestResult) {
  await db().query(`INSERT INTO store_settings (key,value) VALUES ($1,$2)
    ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`, [key, JSON.stringify(value)]);
}

export async function smsTemplate(event: SmsEvent): Promise<SmsTemplate> {
  const saved = await readSetting<SmsTemplate>(`sms_template_${event}`);
  if (saved) return saved;
  if (event === "login") return { templateId: Number(process.env.SMS_TEMPLATE_ID || 259263), parameter: process.env.SMS_CODE_PARAMETER || "CODE", enabled: true };
  return event === "confirm" ? { templateId: 868696, parameter: "TOKEN", enabled: true }
    : { templateId: 841736, parameter: "ORDERID", enabled: true };
}

export function saveSmsTemplate(event: SmsEvent, template: SmsTemplate) {
  return writeSetting(`sms_template_${event}`, { ...template, enabled: event === "login" || template.enabled });
}

export function lastSmsTest() { return readSetting<SmsTestResult>("sms_last_test"); }
export function recordSmsTest(result: SmsTestResult) { return writeSetting("sms_last_test", result); }
