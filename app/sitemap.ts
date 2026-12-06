import type { MetadataRoute } from "next";
import { db } from "@/lib/db";
import { productMedia, type ProductMedia } from "@/lib/product-media";
import { productUrl } from "@/lib/product-url";
import { publicUrl } from "@/lib/public-url";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [{ rows: products }, { rows: categories }] = await Promise.all([
    db().query<{ id: string; image: string; gallery: ProductMedia[]; offerImages: string[] }>(`
      SELECT p.id, p.image, p.gallery, ARRAY(
        SELECT o.image FROM offers o
        WHERE o.product_id=p.id AND o.active<>0 AND o.archived=0 AND o.image<>''
        ORDER BY o.sequence
      ) AS "offerImages"
      FROM products p WHERE p.status='published' ORDER BY p.id`),
    db().query<{ id: string }>(`WITH RECURSIVE published_categories(id) AS (
      SELECT category_id FROM products WHERE status='published' AND category_id IS NOT NULL
      UNION SELECT c.parent_id FROM categories c JOIN published_categories p ON c.id=p.id WHERE c.parent_id IS NOT NULL
    ) SELECT id FROM published_categories ORDER BY id`),
  ]);
  return [
    { url: publicUrl("/") },
    ...products.map(({ id, image, gallery, offerImages }) => ({
      url: publicUrl(productUrl(id)),
      images: [...productMedia(image, gallery, offerImages).values()]
        .filter(item => item.kind === "image")
        // Next.js interpolates image URLs directly into the XML.
        .map(item => publicUrl(item.url).replace(/&/g, "&amp;")),
    })),
    ...categories.map(({ id }) => ({ url: publicUrl(`/?category=${encodeURIComponent(id)}`) })),
  ];
}
