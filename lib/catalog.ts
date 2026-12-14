import type { PoolClient } from "pg";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { basalamId } from "./basalam";
import { localizeBasalamMedia } from "./basalam-media";
import { digits } from "./contact";
import { db, transaction } from "./db";
import { nextPageCount, paginationLimit } from "./pagination";
import { basalamMediaUrl } from "./product-media";
import { categorySpecifications, seoDescriptionLimit, seoTitleLimit } from "./product-seo";
import { money, selectionKey, type Category, type Offer, type Product } from "./shared";

const id = z.string().regex(/^[A-Za-z0-9-]{1,80}$/);
const imageUrl = /^\/(uploads|demo)\/[a-z0-9-]+\.(jpg|jpeg|png|webp)$/i;
const videoUrl = /^\/(uploads|demo)\/[a-z0-9-]+\.(mp4|webm)$/i;
const image = z.string().max(500).refine((value) => !value || imageUrl.test(value) || basalamMediaUrl(value));
const imageAlt = z.string().trim().max(250).optional();
const gallery = z.array(z.discriminatedUnion("kind",[
  z.object({ kind:z.literal("image"),url:z.string().max(500).refine(value => imageUrl.test(value) || basalamMediaUrl(value)),alt:imageAlt }),
  z.object({ kind:z.literal("video"),url:z.string().max(500).refine(value => videoUrl.test(value) || basalamMediaUrl(value)) }),
])).refine((items) => new Set(items.map((item) => item.url)).size === items.length);
const maxPrice = 1_000_000_000;
export const integer = z.number().int().min(0).max(maxPrice);
const attributeSchema = z.object({
  id, name: z.string().trim().min(1).max(60),
  values: z.array(z.object({ id, name: z.string().trim().min(1).max(60) })).min(1).max(30),
});
const offerSchema = z.object({
  id, options: z.record(id, id), price: integer, salePrice: integer.nullable().optional(), expectedStock: integer.optional(),
  expectedPrice: z.object({ price: z.number().int(), salePrice: z.number().int().nullable() }).optional(),
  stock: integer, weight: integer, sku: z.string().trim().min(1).max(80),
  image: z.union([image,z.string().max(500).regex(videoUrl)]), active: z.boolean(),
}).refine((offer) => !offer.active || offer.price > 0);
const purchaseUrl = z.string().trim().max(2048).refine((value) => {
  const url = /^https?:\/\//i.test(value) ? URL.parse(value) : null;
  return !!url && !url.username && !url.password;
});
const productSchema = z.object({
  id: id.optional(), title: z.string().trim().min(1).max(150), description: z.string().trim().max(10000),
  seoTitle: z.string().trim().max(seoTitleLimit).optional(),
  seoDescription: z.string().trim().max(seoDescriptionLimit).optional(),
  categoryId: z.union([id, z.literal("")]), kind: z.enum(["simple", "variable"]),
  status: z.enum(["draft", "published"]), image, imageAlt, gallery: gallery.optional(),
  basalamUrl: z.string().trim().pipe(z.union([z.literal(""), purchaseUrl.refine(value => !!basalamId(value))])).optional(),
  alternativePurchase: z.object({ url: purchaseUrl, type: z.enum(["installment", "cheaper"]) }).nullish(),
  attributes: z.array(attributeSchema).max(8), offers: z.array(offerSchema).max(300),
});

type OfferRow = Omit<Offer, "options" | "active"> & { options: string; active: number };
type ProductRow = Omit<Product, "attributes" | "offers"> & { attributes: string; offers: OfferRow[] };
const productAvailable = "coalesce(v.available,false)";
const productSelect = `SELECT p.id, p.title, p.description, coalesce(p.category_id,'') AS "categoryId",
  p.seo_title AS "seoTitle", p.seo_description AS "seoDescription",
  p.kind, p.status, p.image, p.image_alt AS "imageAlt", p.gallery, p.attributes, p.basalam_url AS "basalamUrl",
  CASE WHEN p.alternative_purchase_url IS NOT NULL THEN
    json_build_object('url',p.alternative_purchase_url,'type',p.alternative_purchase_type) END AS "alternativePurchase",
  coalesce(v.offers,'[]'::json) AS offers
  FROM products p
  LEFT JOIN LATERAL (
    SELECT json_agg(o ORDER BY o.sequence) AS offers, bool_or(o.active<>0 AND o.stock>0) AS available FROM (
      SELECT id,options,price,sale_price AS "salePrice",stock,weight,sku,image,active,sequence
      FROM offers WHERE product_id=p.id AND archived=0
    ) o
  ) v ON true`;

function hydrate(row: ProductRow): Product {
  return {
    ...row, attributes: JSON.parse(row.attributes),
    offers: row.offers.map(({ id,options,price,salePrice,stock,weight,sku,image,active }) =>
      ({ id,options:JSON.parse(options),price,salePrice,stock,weight,sku,image,active:!!active })),
  };
}

const productsPerPage = 12;

export function parseProductPage(value: string | string[] | undefined) {
  if (typeof value !== "string" || !/^\d+$/.test(value)) return 1;
  const page = Number(value);
  return page > 0 && page <= Math.floor(Number.MAX_SAFE_INTEGER / productsPerPage) ? page : 1;
}

export async function productPage(page: number, publicOnly = false, category = "", search = "", status?: Product["status"]) {
  const { rows } = await db().query<ProductRow>(`WITH RECURSIVE category_branch(id) AS (
      SELECT id FROM categories WHERE id=$2
      UNION SELECT c.id FROM categories c JOIN category_branch b ON c.parent_id=b.id
    ) ${productSelect}
    WHERE (NOT $1::boolean OR p.status='published') AND ($2='' OR p.category_id IN (SELECT id FROM category_branch))
      AND ($3='' OR strpos(translate(lower(p.title),'كي','کی'),translate(lower($3),'كي','کی')) > 0)
      AND ($6::text IS NULL OR p.status=$6)
    ORDER BY ($1::boolean AND ${productAvailable}) DESC, p.updated DESC, p.sequence DESC, p.id
    LIMIT $4 OFFSET $5`,[publicOnly,category,search,paginationLimit(productsPerPage),(page - 1) * productsPerPage,status ?? null]);
  return { items: rows.slice(0,productsPerPage).map(hydrate), nextPages: nextPageCount(rows.length,productsPerPage) };
}

export async function productCount() {
  const { rows:[row] } = await db().query<{ count: string }>("SELECT count(*) FROM products");
  return Number(row.count);
}

export async function changeProductPrices(form: FormData) {
  const selection = z.array(id).min(1).max(productsPerPage).safeParse(form.getAll("productId"));
  if (!selection.success || !unique(selection.data)) throw new Error("کالاهای این صفحه را انتخاب کنید.");

  const direction = form.get("direction");
  const mode = form.get("mode");
  const raw = form.get("value");
  if ((direction !== "increase" && direction !== "decrease") || (mode !== "percent" && mode !== "fixed")) {
    throw new Error("نوع تغییر قیمت را انتخاب کنید.");
  }
  const value = typeof raw === "string" ? digits(raw.trim()).replace("٫", ".") : "";
  const format = mode === "percent" ? /^\d{1,10}(?:\.\d{1,2})?$/ : /^(?:\d{1,10}|\d{1,3}(?:[,٬]\d{3}){1,3})$/;
  const amount = Number(value.replace(/[,٬]/g, ""));
  if (!format.test(value) || amount <= 0 || amount > maxPrice) {
    throw new Error(mode === "percent" ? "درصدی معتبر و بیشتر از صفر با حداکثر دو رقم اعشار وارد کنید."
      : "مبلغی معتبر و بیشتر از صفر به تومان وارد کنید.");
  }
  const sign = direction === "increase" ? 1 : -1;
  const multiplier = 10_000 + sign * Math.round(amount * 100);
  const adjust = (price: number) => mode === "fixed" ? price + sign * amount : Math.round(price * multiplier / 10_000);

  return transaction(async client => {
    const { rows } = await client.query<Pick<Offer, "id" | "sku" | "price" | "salePrice"> &
      Pick<Product, "title" | "kind"> & { productId: string }>(`
      SELECT o.id, o.product_id AS "productId", o.sku, p.title, p.kind, o.price, o.sale_price AS "salePrice"
      FROM offers o JOIN products p ON p.id=o.product_id
      WHERE o.product_id=ANY($1::text[]) AND o.archived=0 AND o.price>0
      ORDER BY o.id COLLATE "C" FOR UPDATE OF o`, [selection.data]);
    if (new Set(rows.map(row => row.productId)).size !== selection.data.length) {
      throw new Error("بعضی از کالاهای انتخاب‌شده قیمت ندارند یا حذف شده‌اند. صفحه را رفرش کنید.");
    }
    const changes = rows.flatMap(row => {
      const price = adjust(row.price);
      const salePrice = row.salePrice === null ? null : adjust(row.salePrice);
      const item = row.kind === "variable" ? `«${row.title}» (کد تنوع ${row.sku})` : `«${row.title}»`;
      if (price < 1) throw new Error(`قیمت اصلی ${item} پس از تغییر صفر یا منفی می‌شود.`);
      if (price > maxPrice) throw new Error(`قیمت اصلی ${item} پس از تغییر از سقف ${money(maxPrice)} بیشتر می‌شود.`);
      if (salePrice !== null) {
        if (salePrice < 1) throw new Error(`قیمت تخفیف‌دار ${item} پس از تغییر صفر یا منفی می‌شود.`);
        if (salePrice >= price) {
          throw new Error(`قیمت تخفیف‌دار ${item} پس از گرد کردن با قیمت اصلی برابر می‌شود.`);
        }
      }
      return price === row.price && salePrice === row.salePrice ? [] : [{ ...row, price, salePrice }];
    });
    if (!changes.length) throw new Error("با گرد کردن به تومان، قیمت‌ها تغییری نمی‌کنند.");
    await client.query(`
      UPDATE offers o SET price=change.price, sale_price=change.sale_price
      FROM unnest($1::text[], $2::integer[], $3::integer[]) AS change(id, price, sale_price)
      WHERE o.id=change.id`, [changes.map(row => row.id), changes.map(row => row.price), changes.map(row => row.salePrice)]);
    return new Set(changes.map(row => row.productId)).size;
  });
}

export async function featuredProduct() {
  const { rows:[row] } = await db().query<Pick<Product,"id" | "title" | "image">>(`
    SELECT id,title,image FROM products WHERE status='published' AND image<>''
    ORDER BY (id='demo-sadena-67111427') DESC, updated DESC, sequence DESC, id LIMIT 1`);
  return row;
}

export async function relatedProducts(id: string, categoryId: string) {
  const { rows } = await db().query<ProductRow>(`${productSelect}
    WHERE p.status='published' AND p.id<>$1
    ORDER BY ${productAvailable} DESC, (coalesce(p.category_id,'') = $2) DESC, p.updated DESC, p.sequence DESC LIMIT 4`,[id,categoryId]);
  return rows.map(hydrate);
}

export async function product(id: string, publicOnly = false, client: PoolClient | ReturnType<typeof db> = db()) {
  const { rows:[row] } = await client.query<ProductRow>(`${productSelect} WHERE p.id=$1 AND (NOT $2::boolean OR p.status='published')`,
    [id,publicOnly]);
  return row && hydrate(row);
}

export async function categories({ includeSeoSpecs = false } = {}) {
  const { rows } = await db().query<Category>(`SELECT id,name,parent_id AS "parentId"
    ${includeSeoSpecs ? ',seo_specs AS "seoSpecs"' : ""} FROM categories`);
  return rows.sort((a, b) => a.name.localeCompare(b.name,"fa"));
}

export async function saveCategory(categoryId: string, rawName: string, parentId?: string, rawSeoSpecs?: string) {
  const name = rawName.trim();
  if (!name || name.length > 80) throw new Error("نام دسته را وارد کنید.");
  const specs = rawSeoSpecs === undefined ? undefined : categorySpecifications(rawSeoSpecs);
  if (specs && (specs.length > 12 || specs.some(spec => spec.length > 60))) {
    throw new Error("حداکثر ۱۲ مشخصه وارد کنید. هر مشخصه حداکثر ۶۰ نویسه باشد.");
  }
  const seoSpecs = specs?.join("\n") ?? null;
  await transaction(async client => {
    if (parentId) {
      const { rows } = await client.query<{ id: string }>(`WITH RECURSIVE ancestors(id,parent_id) AS (
        SELECT id,parent_id FROM categories WHERE id=$1
        UNION SELECT c.id,c.parent_id FROM categories c JOIN ancestors a ON c.id=a.parent_id
      ) SELECT id FROM ancestors`,[parentId]);
      if (!rows.length) throw new Error("دستهٔ والد پیدا نشد.");
      if (rows.some(row => row.id === categoryId)) throw new Error("دستهٔ والد را از بیرون این شاخه انتخاب کنید.");
    }
    if ((await client.query("SELECT 1 FROM categories WHERE name=$1 AND id<>$2",[name,categoryId])).rowCount) {
      throw new Error("این نام برای دستهٔ دیگری استفاده شده است.");
    }
    if (categoryId) {
      const result = await client.query(`UPDATE categories SET name=$1,
        parent_id=CASE WHEN $3::text IS NULL THEN parent_id ELSE NULLIF($3,'') END,
        seo_specs=coalesce($4,seo_specs) WHERE id=$2`,[name,categoryId,parentId ?? null,seoSpecs]);
      if (!result.rowCount) throw new Error("دسته پیدا نشد.");
    } else {
      await client.query("INSERT INTO categories (id,name,parent_id,seo_specs) VALUES ($1,$2,$3,coalesce($4,''))",
        [randomUUID(),name,parentId || null,seoSpecs]);
    }
  });
}

function unique(values: string[]) {
  return new Set(values).size === values.length;
}

export async function saveProduct(input: unknown, createOnly = false) {
  const parsed = productSchema.safeParse(input);
  if (!parsed.success) {
    const fields = z.flattenError(parsed.error).fieldErrors;
    if (fields.basalamUrl) throw new Error("لینک صفحهٔ کالا در باسلام را وارد کنید.");
    if (fields.alternativePurchase) throw new Error("لینک معتبر و نوع خرید جایگزین را وارد کنید.");
    if (fields.seoTitle || fields.seoDescription) throw new Error("طول عنوان سئو و توضیح متا را بررسی کنید.");
    throw new Error("عنوان، قیمت، وزن، موجودی و کد کالا را بررسی کنید.");
  }
  const item = parsed.data;
  const productId = item.id ?? randomUUID();
  const attributes = item.kind === "variable" ? item.attributes : [];
  const offers = item.offers;
  if (!unique(attributes.map((a) => a.id)) || !unique(attributes.map((a) => a.name))
      || attributes.some((a) => !unique(a.values.map((v) => v.id)) || !unique(a.values.map((v) => v.name)))) {
    throw new Error("نام ویژگی‌ها و مقادیر هر ویژگی باید یکتا باشد.");
  }
  if ((item.kind === "simple" && offers.length !== 1)
      || (item.kind === "variable" && offers.length > 0 && attributes.length === 0)
      || (item.status === "published" && !offers.some((offer) => offer.active))) {
    throw new Error("برای انتشار، حداقل یک گزینهٔ فعال تعریف کنید.");
  }
  if (!unique(offers.map((offer) => offer.id)) || !unique(offers.map((offer) => offer.sku))
      || !unique(offers.map((offer) => selectionKey(offer.options)))) {
    throw new Error("ترکیب و کد کالا باید یکتا باشند.");
  }
  for (const offer of offers) {
    if (offer.salePrice != null && (offer.salePrice < 1 || offer.salePrice >= offer.price)) {
      throw new Error("قیمت با تخفیف باید بیشتر از صفر و کمتر از قیمت اصلی باشد.");
    }
    if (Object.keys(offer.options).length !== attributes.length
        || !attributes.every((a) => a.values.some((v) => v.id === offer.options[a.id]))) {
      throw new Error("برای هر ترکیب یک مقدار معتبر از هر ویژگی انتخاب کنید.");
    }
  }
  const previousGallery = item.id && !item.gallery
    ? (await db().query<{ gallery: Product["gallery"] }>("SELECT gallery FROM products WHERE id=$1",[item.id])).rows[0]?.gallery
    : undefined;
  const media = await localizeBasalamMedia(item.image,item.gallery ?? previousGallery,offers.map(offer => offer.image));
  return transaction(async (client) => {
    if (item.id) await client.query(
      'SELECT id FROM offers WHERE product_id=$1 ORDER BY id COLLATE "C" FOR UPDATE', [item.id]);
    const previous = item.id ? await product(item.id,false,client) : undefined;
    if (createOnly && previous) return productId;
    if (item.id && !previous && !createOnly) throw new Error("کالا پیدا نشد.");
    if (item.categoryId && !(await client.query("SELECT 1 FROM categories WHERE id=$1",[item.categoryId])).rowCount) {
      throw new Error("دستهٔ انتخاب‌شده پیدا نشد.");
    }
    for (const offer of offers) {
      if ((await client.query("SELECT 1 FROM offers WHERE sku=$1 AND product_id<>$2 AND archived=0",[offer.sku,productId])).rowCount) {
        throw new Error(`کد کالای «${offer.sku}» پیش‌تر استفاده شده است.`);
      }
      const existing = previous?.offers.find((old) => old.id === offer.id);
      if (existing && offer.expectedStock !== undefined && existing.stock !== offer.expectedStock) {
        throw new Error("موجودی کالا پس از باز شدن فرم تغییر کرده است. صفحه را تازه کنید.");
      }
      if (existing && offer.expectedPrice
          && (existing.price !== offer.expectedPrice.price || existing.salePrice !== offer.expectedPrice.salePrice)) {
        throw new Error("قیمت کالا پس از باز شدن فرم تغییر کرده است. صفحه را رفرش کنید.");
      }
      if (!existing && (await client.query("SELECT 1 FROM offers WHERE id=$1",[offer.id])).rowCount) {
        throw new Error("شناسهٔ ترکیب معتبر نیست.");
      }
    }
    if (previousGallery && JSON.stringify(previousGallery) !== JSON.stringify(previous?.gallery)) {
      throw new Error("گالری کالا تغییر کرده است. صفحه را تازه کنید.");
    }
    const gallery = item.gallery || previousGallery ? media.gallery : previous?.gallery ?? [];
    const cover = media.image || gallery.find((entry) => entry.kind === "image")?.url || "";
    await client.query(`INSERT INTO products (id,title,description,category_id,kind,status,image,attributes,updated,gallery,image_alt,
      basalam_url,alternative_purchase_url,alternative_purchase_type,seo_title,seo_description)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,coalesce($11,''),coalesce($12,''),$13,$14,coalesce($16,''),coalesce($17,''))
      ON CONFLICT(id) DO UPDATE SET title=excluded.title,description=excluded.description,
      category_id=excluded.category_id,kind=excluded.kind,status=excluded.status,image=excluded.image,
      attributes=excluded.attributes,updated=excluded.updated,gallery=excluded.gallery,
      image_alt=CASE WHEN $11 IS NULL AND products.image=excluded.image THEN products.image_alt ELSE excluded.image_alt END,
      basalam_url=coalesce($12,products.basalam_url),
      alternative_purchase_url=CASE WHEN $15 THEN excluded.alternative_purchase_url ELSE products.alternative_purchase_url END,
      alternative_purchase_type=CASE WHEN $15 THEN excluded.alternative_purchase_type ELSE products.alternative_purchase_type END,
      seo_title=coalesce($16,products.seo_title),seo_description=coalesce($17,products.seo_description)`,
    [productId,item.title,item.description,item.categoryId || null,
      item.kind,item.status,cover,JSON.stringify(attributes),Date.now(),JSON.stringify(gallery),item.image ? item.imageAlt ?? null : "",
      item.basalamUrl ?? null,item.alternativePurchase?.url ?? null,item.alternativePurchase?.type ?? null,
      item.alternativePurchase !== undefined,item.seoTitle ?? null,item.seoDescription ?? null]);
    await client.query("UPDATE offers SET archived=1 WHERE product_id=$1",[productId]);
    for (const [index,offer] of offers.entries()) {
      await client.query(`INSERT INTO offers (id,product_id,options,combination,price,sale_price,stock,weight,sku,image,active)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT(id) DO UPDATE SET options=excluded.options,
        combination=excluded.combination,price=excluded.price,sale_price=excluded.sale_price,stock=excluded.stock,weight=excluded.weight,
        sku=excluded.sku,image=excluded.image,active=excluded.active,archived=0`,
        [offer.id,productId,JSON.stringify(offer.options),selectionKey(offer.options),offer.price,offer.salePrice ?? null,
          offer.stock,offer.weight,offer.sku,media.offerImages[index],+offer.active]);
    }
    return productId;
  });
}

export function variationName(attributes: Product["attributes"], options: Offer["options"]) {
  return attributes.map((a) => a.values.find((v) => v.id === options[a.id])?.name).filter(Boolean).join(" / ");
}
