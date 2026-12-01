import { localizeBasalamImages } from "../lib/basalam-images";
import { closeDb, db, transaction } from "../lib/db";
import type { ProductMedia } from "../lib/product-media";

type CatalogMedia = {
  id: string;
  image: string;
  gallery: ProductMedia[];
  offers: { id: string; image: string }[];
};

async function run() {
  const { rows } = await db().query<CatalogMedia>(`
    SELECT p.id, p.image, p.gallery, coalesce((
      SELECT json_agg(json_build_object('id',o.id,'image',o.image) ORDER BY o.id)
      FROM offers o WHERE o.product_id=p.id
    ),'[]'::json) AS offers
    FROM products p ORDER BY p.id
  `);
  let migrated = 0;
  let failed = 0;
  for (const product of rows) {
    try {
      const media = await localizeBasalamImages(product.image,product.gallery,product.offers.map(offer => offer.image));
      if (!media.changed) continue;
      await transaction(async client => {
        const result = await client.query(`
          UPDATE products SET image=$1,gallery=$2
          WHERE id=$3 AND image=$4 AND gallery=$5::jsonb
        `,[media.image,JSON.stringify(media.gallery),product.id,product.image,JSON.stringify(product.gallery)]);
        if (result.rowCount !== 1) throw new Error("Product media changed. Retry the migration.");
        for (const [index,offer] of product.offers.entries()) {
          if (offer.image === media.offerImages[index]) continue;
          const updated = await client.query("UPDATE offers SET image=$1 WHERE id=$2 AND image=$3",
            [media.offerImages[index],offer.id,offer.image]);
          if (updated.rowCount !== 1) throw new Error("Variant media changed. Retry the migration.");
        }
      });
      migrated++;
    } catch (error) {
      console.error(product.id,error);
      failed++;
    }
  }
  console.log(`Migrated products: ${migrated}. Products with errors: ${failed}.`);
  if (failed) process.exitCode = 1;
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
}).finally(closeDb);
