import { verify } from "node:crypto";
import { z } from "zod";
import { db } from "./db";
import { publicUrl } from "./public-url";
import type { Product } from "./shared";

const publicKey = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAt6Mu4T0pBORY11W+QeM35UsmLO3vsf+6yKpFDEImFk0=
-----END PUBLIC KEY-----`;

export function authenticated(headers: Headers) {
  if (headers.get("X-Torob-Token-Version") !== "1") return false;
  const parts = headers.get("X-Torob-Token")?.split(".");
  if (parts?.length !== 3 || !parts.every(part => /^[\w-]+$/.test(part))) return false;
  const [header, payload, signature] = parts;
  try {
    if (!verify(null, Buffer.from(header + "." + payload), publicKey, Buffer.from(signature,"base64url"))) return false;
    const { alg } = JSON.parse(Buffer.from(header,"base64url").toString());
    const { aud, exp, nbf } = JSON.parse(Buffer.from(payload,"base64url").toString());
    const now = Date.now() / 1000;
    return alg === "EdDSA" && aud === new URL(publicUrl("/")).host &&
      Number.isFinite(exp) && now < exp && Number.isFinite(nbf) && nbf <= now;
  } catch { return false; }
}

export const torobRequest = z.union([
  z.strictObject({ page: z.number().int().positive().max(Math.floor(Number.MAX_SAFE_INTEGER / 100)), sort: z.enum(["date_added_desc","date_updated_desc"]) }),
  z.strictObject({ sort: z.literal("product_id_desc"), cursor: z.string().min(1).max(200).optional() }),
  z.strictObject({ page_uniques: z.array(z.string().min(1).max(200)).min(1) }),
  z.strictObject({ page_urls: z.array(z.url().max(1500)).min(1) }),
]);

export function offerUrl(productId: string, offerId: string) {
  return publicUrl(`/products/${encodeURIComponent(productId)}?offer=${encodeURIComponent(offerId)}`);
}

type FeedRow = {
  id: string; product_id: string; title: string; attributes: string; options: string;
  description: string; cover: string; image: string; gallery: Product["gallery"];
  category: string | null; price: number; sale_price: number | null; available: boolean;
  added: string; changed: string;
};

function format(row: FeedRow) {
  const options = JSON.parse(row.options);
  const attributes: Product["attributes"] = JSON.parse(row.attributes);
  const spec = Object.fromEntries(attributes.map(a => [a.name,a.values.find(v => v.id === options[a.id])?.name ?? ""]));
  const images = [row.image,row.cover,...row.gallery.filter(m => m.kind === "image").map(m => m.url)];
  return {
    page_unique: row.id, page_url: offerUrl(row.product_id,row.id), product_group_id: row.product_id,
    title: [row.title,...Object.values(spec)].join(" - ").slice(0,500), spec,
    current_price: row.available ? row.sale_price ?? row.price : 0,
    old_price: row.sale_price !== null && row.available ? row.price : undefined, availability: row.available,
    category_name: row.category ?? undefined, short_desc: row.description.slice(0,500),
    image_links: [...new Set(images.filter(url => url && !/\.(mp4|webm)($|\?)/i.test(url)).map(publicUrl))],
    date_added: row.added, date_updated: row.changed,
  };
}

export async function torobProducts(input: z.infer<typeof torobRequest>) {
  let filter = "true", order = "o.id DESC";
  const args: unknown[] = [];
  const page = "page" in input ? input.page : 1;
  const cursorMode = "sort" in input && input.sort === "product_id_desc";
  if ("page_urls" in input) {
    const origin = new URL(publicUrl("/")).origin;
    const pairs = input.page_urls.flatMap(value => {
      const url = new URL(value);
      const path = /^\/products\/([\w-]+)\/?$/.exec(url.pathname);
      return url.origin === origin && path ? [[path[1],url.searchParams.get("offer")]] : [];
    });
    args.push(pairs.map(p => p[0]),pairs.map(p => p[1]));
    filter = "EXISTS (SELECT FROM unnest($1::text[],$2::text[]) AS u(product_id,offer_id) WHERE u.product_id=p.id AND (u.offer_id IS NULL OR u.offer_id=o.id))";
  } else if ("page_uniques" in input) {
    args.push(input.page_uniques);
    filter = "o.id=ANY($1::text[])";
  } else if (input.sort === "product_id_desc") {
    if (input.cursor) { filter = "o.id < $1"; args.push(input.cursor); }
  } else {
    order = (input.sort === "date_added_desc" ? "t.added" : "t.changed") + " DESC,o.id DESC";
  }

  const from = `FROM torob_offers t JOIN offers o ON o.id=t.offer_id JOIN products p ON p.id=o.product_id
    WHERE t.visible AND ${filter}`;
  const limited = "sort" in input;
  const result = await db().query<{ total: string | null; items: FeedRow[] }>(`
    SELECT ${cursorMode ? "NULL" : "(SELECT count(*) " + from + ")"} AS total,
      coalesce((SELECT json_agg(r) FROM (
        SELECT o.id,o.product_id,p.title,p.attributes,o.options,p.description,p.image AS cover,o.image,p.gallery,
          (SELECT name FROM categories WHERE id=p.category_id) AS category,o.price,o.sale_price,
          o.stock > o.reserved AS available,t.added,t.changed
        ${from} ORDER BY ${order} ${limited ? "LIMIT " + (cursorMode ? 101 : 100) + " OFFSET " + ((page-1)*100) : ""}
      ) r),'[]') AS items`,args);
  const { items,total } = result.rows[0];
  const rows = cursorMode ? items.slice(0,100) : items;
  return { api_version: "torob_api_v3", current_page: cursorMode ? undefined : page,
    total: cursorMode ? null : Number(total), max_pages: cursorMode ? null : Math.max(1,Math.ceil(Number(total)/100)),
    next_cursor: cursorMode && items.length > 100 ? rows[99].id : null, products: rows.map(format) };
}
