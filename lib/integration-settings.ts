import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from "node:crypto";
import { link, mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { PoolClient } from "pg";
import { db } from "./db";
import { dataDir } from "./uploads";

export type Integration = "zarinpal" | "sms";
type StoredIntegration = Integration | "digipay" | "torobpay" | "zibal";
export type CredentialSource = "panel" | "environment" | "missing";

function environmentCredential(integration: StoredIntegration) {
  if (integration === "zarinpal") return process.env.ZARINPAL_MERCHANT_ID;
  if (integration === "sms") return process.env.SMS_API_KEY;
}

async function integrationEncryptionKey(create = false): Promise<Buffer> {
  const directory = dataDir();
  const path = join(directory, "sms-encryption.key");
  try {
    return await readFile(path);
  } catch (error) {
    if (!create || (error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }

  await mkdir(directory, { recursive: true });
  const temporary = `${path}.${randomUUID()}`;
  const key = randomBytes(32);
  await writeFile(temporary, key, { flag: "wx", mode: 0o600 });
  try {
    // Publish the complete key atomically, even if two processes save at once.
    await link(temporary, path);
    return key;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    return await readFile(path);
  } finally {
    await unlink(temporary);
  }
}

async function storedCredential(integration: StoredIntegration, client: PoolClient | ReturnType<typeof db> = db()) {
  const { rows: [setting] } = await client.query<{ value: string }>(
    "SELECT value FROM store_settings WHERE key = $1", [`integration_${integration}`],
  );
  return setting?.value;
}

export async function credentialSource(integration: StoredIntegration): Promise<CredentialSource> {
  if (await storedCredential(integration)) return "panel";
  return environmentCredential(integration) ? "environment" : "missing";
}

export async function readCredential(integration: StoredIntegration, client?: PoolClient) {
  const stored = await storedCredential(integration, client);
  if (!stored) return environmentCredential(integration);
  if (integration === "zarinpal") return stored;
  return decryptIntegrationSecret(stored);
}

export async function decryptIntegrationSecret(stored: string) {
  const [iv, tag, ciphertext] = stored.split(".").map(part => Buffer.from(part, "base64url"));
  const decipher = createDecipheriv("aes-256-gcm", await integrationEncryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

export async function saveCredential(integration: StoredIntegration, credential: string) {
  const value = integration === "zarinpal" ? credential : await encryptIntegrationSecret(credential);

  await db().query(`
    INSERT INTO store_settings (key, value) VALUES ($1, $2)
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
  `, [`integration_${integration}`, value]);
}

export async function isZarinpalEnabled() {
  const { rows: [setting] } = await db().query<{ value: string }>(
    "SELECT value FROM store_settings WHERE key = 'integration_zarinpal_enabled'",
  );
  return setting?.value !== "false";
}

export async function saveZarinpalSettings(enabled: boolean, merchant?: string) {
  await db().query(`
    INSERT INTO store_settings (key, value)
    SELECT key, value FROM (VALUES ('integration_zarinpal_enabled', $1::text), ('integration_zarinpal', $2::text)) AS settings(key, value)
    WHERE value IS NOT NULL
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
  `, [String(enabled), merchant ?? null]);
}

export async function encryptIntegrationSecret(credential: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", await integrationEncryptionKey(true), iv);
  const ciphertext = Buffer.concat([cipher.update(credential, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), ciphertext].map(part => part.toString("base64url")).join(".");
}
