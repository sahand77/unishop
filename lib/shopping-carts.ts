import { z } from "zod";
import { variationName } from "./catalog";
import { db } from "./db";
import { nextPageCount, paginationLimit } from "./pagination";
import type { Attribute, CartLine, Offer } from "./shared";

export const cartSnapshotSchema = z.object({
  id: z.string().regex(/^[0-9a-f]{32}$/),
  customerId: z.uuid().nullable(),
  revision: z.number().int().positive(),
  items: z.array(z.object({
    id: z.string().regex(/^[a-z0-9-]{1,80}$/i),
    quantity: z.number().int().min(1).max(99),
  })).max(500).refine(items => new Set(items.map(item => item.id)).size === items.length),
});

export async function saveCartSnapshot({ id, customerId, revision, items }: z.infer<typeof cartSnapshotSchema>) {
  await db().query(`
    INSERT INTO shopping_carts (id, customer_id, revision, items)
    SELECT $1, $2, $3, COALESCE(jsonb_agg(line.item ORDER BY line.position), '[]'::jsonb)
    FROM jsonb_array_elements($4::jsonb) WITH ORDINALITY AS line(item, position)
    JOIN offers ON offers.id = line.item->>'id'
    ON CONFLICT (id) DO UPDATE SET
      customer_id = CASE WHEN shopping_carts.items = EXCLUDED.items
        THEN COALESCE(EXCLUDED.customer_id, shopping_carts.customer_id) ELSE EXCLUDED.customer_id END,
      revision = EXCLUDED.revision,
      items = EXCLUDED.items,
      updated = clock_timestamp()
    WHERE shopping_carts.revision < EXCLUDED.revision OR (
      shopping_carts.revision = EXCLUDED.revision AND shopping_carts.items = EXCLUDED.items
      AND EXCLUDED.customer_id IS NOT NULL AND shopping_carts.customer_id IS DISTINCT FROM EXCLUDED.customer_id
    )`, [id, customerId, revision, JSON.stringify(items)]);
}

type AdminCartLine = CartLine & {
  productId: string | null;
  title: string | null;
  price: number | null;
  purchasable: boolean;
  attributes: string | null;
  options: string | null;
};

const pageSize = 25;

export async function shoppingCartPage(page: number) {
  const { rows } = await db().query<{ id: string; mobile: string | null; updated: Date; items: AdminCartLine[] }>(`
    SELECT cart.id, customers.mobile, cart.updated, details.items
    FROM (
      SELECT * FROM shopping_carts WHERE jsonb_array_length(items) > 0
      ORDER BY updated DESC, id DESC LIMIT $1 OFFSET $2
    ) AS cart
    LEFT JOIN customers ON customers.id = cart.customer_id
    CROSS JOIN LATERAL (
      SELECT jsonb_agg(jsonb_build_object(
        'id', line.item->>'id', 'quantity', line.item->'quantity',
        'productId', p.id, 'title', p.title, 'price', COALESCE(o.sale_price, o.price),
        'purchasable', COALESCE(p.status = 'published' AND o.active = 1 AND o.archived = 0
          AND o.stock >= (line.item->>'quantity')::int, false),
        'attributes', p.attributes, 'options', o.options
      ) ORDER BY line.position) AS items
      FROM jsonb_array_elements(cart.items) WITH ORDINALITY AS line(item, position)
      LEFT JOIN offers o ON o.id = line.item->>'id'
      LEFT JOIN products p ON p.id = o.product_id
    ) AS details
    ORDER BY cart.updated DESC, cart.id DESC`, [paginationLimit(pageSize), (page - 1) * pageSize]);
  const items = rows.slice(0, pageSize).map(cart => ({
    ...cart,
    items: cart.items.map(({ attributes, options, ...line }) => ({
      ...line,
      variant: attributes && options
        ? variationName(JSON.parse(attributes) as Attribute[], JSON.parse(options) as Offer["options"])
        : "",
    })),
  }));
  return { items, nextPages: nextPageCount(rows.length, pageSize) };
}
