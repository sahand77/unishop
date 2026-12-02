import { unstable_cache } from "next/cache";
import { cache } from "react";
import { z } from "zod";
import { digits } from "./contact";
import { db } from "./db";

export const defaultStoreName = "یونی‌شاپ";
export const storeNameTag = "store-name";

export function defaultStoreTitle(name: string) {
  return `${name} | فروشگاه آنلاین`;
}

export function defaultStoreDescription(name: string) {
  return `فروشگاه آنلاین ${name} برای خرید کالاهای روزمره`;
}

export async function readStoreName() {
  const { rows: [setting] } = await db().query<{ value: string }>(
    "SELECT value FROM store_settings WHERE key = 'store_name'",
  );
  return setting?.value ?? defaultStoreName;
}

export const storeName = cache(unstable_cache(readStoreName, [storeNameTag], { tags: [storeNameTag] }));

export const storeLogo = cache(unstable_cache(async () => {
  const { rows: [setting] } = await db().query<{ value: string }>(
    "SELECT value FROM store_settings WHERE key = 'store_logo'",
  );
  return setting?.value ?? "";
}, ["store-logo"], { tags: [storeNameTag] }));

export async function saveStoreIdentity(name: string, logo: string) {
  await db().query(`
    INSERT INTO store_settings (key, value) VALUES ('store_name', $1), ('store_logo', $2)
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
  `, [name, logo]);
}

export const homeSeoTag = "home-seo";

async function readHomeSeo() {
  const { rows } = await db().query<{ key: string; value: string }>(
    "SELECT key, value FROM store_settings WHERE key IN ('home_seo_title', 'home_seo_description')",
  );
  const settings = new Map(rows.map(({ key, value }) => [key, value]));
  return {
    title: settings.get("home_seo_title") ?? "",
    description: settings.get("home_seo_description") ?? "",
  };
}

export const homeSeo = cache(unstable_cache(readHomeSeo, [homeSeoTag], { tags: [homeSeoTag] }));

export async function saveHomeSeo(title: string, description: string) {
  await db().query(`
    INSERT INTO store_settings (key, value) VALUES ('home_seo_title', $1), ('home_seo_description', $2)
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
  `, [title, description]);
}

export const storeFooterTag = "store-footer";

export function storePhoneHref(phone: string) {
  return `tel:${digits(phone).replaceAll(/[ ().-]/g, "")}`;
}

export const storeFooterSchema = z.object({
  address: z.string().trim().max(500, "آدرس فروشگاه باید حداکثر ۵۰۰ نویسه باشد."),
  phone: z.string().trim().max(40, "شمارهٔ تماس بیش از حد طولانی است.").refine(phone =>
    !phone || ( /^\+?[0-9۰-۹٠-٩ ().-]+$/.test(phone) && /^tel:\+?[0-9]{3,15}$/.test(storePhoneHref(phone)) ),
  "شمارهٔ تماس معتبر وارد کنید."),
  socialLinks: z.array(z.object({
    name: z.string().trim().min(1, "نام شبکهٔ اجتماعی را وارد کنید.").max(60, "نام شبکهٔ اجتماعی باید حداکثر ۶۰ نویسه باشد."),
    url: z.string().trim().max(2048).refine(value => {
      const url = /^https?:\/\//i.test(value) ? URL.parse(value) : null;
      return url && !url.username && !url.password;
    }, "لینک شبکهٔ اجتماعی باید یک آدرس معتبر با http یا https باشد."),
    logo: z.string().regex(/^(?:\/uploads\/[0-9a-f-]{36}\.(?:jpg|png|webp))?$/, "لوگوی شبکهٔ اجتماعی معتبر نیست."),
  })).max(12, "حداکثر ۱۲ شبکهٔ اجتماعی می‌توانید اضافه کنید."),
});

export type StoreFooterSettings = z.infer<typeof storeFooterSchema>;

async function readStoreFooter(): Promise<StoreFooterSettings> {
  const { rows: [setting] } = await db().query<{ value: string }>(
    "SELECT value FROM store_settings WHERE key = 'store_footer'",
  );
  return setting ? storeFooterSchema.parse(JSON.parse(setting.value)) : { address: "", phone: "", socialLinks: [] };
}

export const storeFooter = cache(unstable_cache(readStoreFooter, [storeFooterTag], { tags: [storeFooterTag] }));

export async function saveStoreFooter(footer: StoreFooterSettings) {
  await db().query(`
    INSERT INTO store_settings (key, value) VALUES ('store_footer', $1)
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
  `, [JSON.stringify(footer)]);
}

export const storeEnamadTag = "store-enamad";

async function readStoreEnamad() {
  const { rows: [setting] } = await db().query<{ value: string }>(
    "SELECT value FROM store_settings WHERE key = 'store_enamad'",
  );
  return setting?.value ?? "";
}

export const storeEnamad = cache(unstable_cache(readStoreEnamad, [storeEnamadTag], { tags: [storeEnamadTag] }));

export async function saveStoreEnamad(embed: string) {
  await db().query(`
    INSERT INTO store_settings (key, value) VALUES ('store_enamad', $1)
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
  `, [embed]);
}
