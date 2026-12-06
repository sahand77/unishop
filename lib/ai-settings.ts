import { z } from "zod";
import { db } from "./db";
import { decryptIntegrationSecret, encryptIntegrationSecret } from "./integration-settings";

export const aiSettingsInput = z.object({
  endpoint: z.string().trim().max(2048).transform((value, ctx) => {
    const url = URL.parse(value);
    if (!url || url.protocol !== "https:" || url.username || url.password || url.search || url.hash ||
        !url.pathname.replace(/\/+$/, "").endsWith("/chat/completions")) {
      ctx.addIssue({ code: "custom", message: "آدرس کامل Chat Completions را با HTTPS و بدون پارامتر وارد کنید." });
      return z.NEVER;
    }
    url.pathname = url.pathname.replace(/\/+$/, "");
    return url.href;
  }),
  model: z.string().trim().min(1, "شناسهٔ مدل را وارد کنید.").max(200),
  apiKey: z.string().trim().max(2048).regex(/^[!-~]*$/, "قالب کلید API معتبر نیست."),
  removeKey: z.boolean(),
});

type AiSettingsInput = z.output<typeof aiSettingsInput>;
type StoredAiSettings = { endpoint: string; model: string; encryptedKey?: string };
export type AiSettings = Pick<StoredAiSettings, "endpoint" | "model"> & { hasApiKey: boolean };

async function storedAiSettings(): Promise<StoredAiSettings | undefined> {
  const { rows: [row] } = await db().query<{ settings: StoredAiSettings }>(
    "SELECT value::jsonb AS settings FROM store_settings WHERE key = 'ai_settings'",
  );
  return row?.settings;
}

export async function aiSettings(): Promise<AiSettings> {
  const saved = await storedAiSettings();
  return { endpoint: saved?.endpoint ?? "", model: saved?.model ?? "", hasApiKey: Boolean(saved?.encryptedKey) };
}

export async function savedAiConnection() {
  const saved = await storedAiSettings();
  if (!saved?.endpoint || !saved.model) return null;
  const apiKey = saved.encryptedKey ? await decryptIntegrationSecret(saved.encryptedKey) : "";
  return { endpoint: saved.endpoint, model: saved.model, apiKey };
}

export async function testCredential(input: AiSettingsInput) {
  if (input.removeKey || input.apiKey) return input.removeKey ? "" : input.apiKey;
  const saved = await storedAiSettings();
  if (saved?.endpoint === input.endpoint && saved.encryptedKey) {
    return decryptIntegrationSecret(saved.encryptedKey);
  }
  return "";
}

export async function saveAiSettings({ endpoint, model, apiKey, removeKey }: AiSettingsInput) {
  const settings = { endpoint, model, encryptedKey: apiKey ? await encryptIntegrationSecret(apiKey) : undefined };
  await db().query(`
    INSERT INTO store_settings (key, value) VALUES ('ai_settings', $1)
    ON CONFLICT (key) DO UPDATE SET value = CASE
      WHEN NOT $2::boolean AND EXCLUDED.value::jsonb->>'encryptedKey' IS NULL
        AND store_settings.value::jsonb->>'endpoint' = EXCLUDED.value::jsonb->>'endpoint'
      THEN (store_settings.value::jsonb || EXCLUDED.value::jsonb)::text
      ELSE EXCLUDED.value
    END
  `, [JSON.stringify(settings), removeKey]);
}
