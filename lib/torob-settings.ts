import { db, transaction } from "./db";
import { encryptIntegrationSecret } from "./integration-settings";
import { nextPageCount, paginationLimit } from "./pagination";
import type { Product } from "./shared";

export async function torobSettings() {
  const { rows: [settings] } = await db().query<{ enabled: boolean; has_token: boolean }>(
    "SELECT enabled, token IS NOT NULL AS has_token FROM torob_dispatch WHERE singleton",
  );
  return settings;
}

export async function saveTorobSettings(enabled: boolean, replacement: string, removeToken: boolean) {
  const encrypted = replacement ? await encryptIntegrationSecret(replacement) : null;
  return transaction(async client => {
    const { rows: [previous] } = await client.query<{ enabled: boolean; token: string | null }>(
      "SELECT enabled, token FROM torob_dispatch WHERE singleton FOR UPDATE",
    );
    const token = removeToken ? null : encrypted ?? previous.token;
    if (enabled && !token) return false;

    if (enabled && !previous.enabled) {
      await client.query(`
        WITH current_offers AS (
          SELECT o.id, to_timestamp(p.updated/1000.0) AS added,
                 p.status='published' AND o.active=1 AND o.archived=0 AS visible
          FROM offers o JOIN products p ON p.id=o.product_id
        )
        INSERT INTO torob_offers AS tracked (offer_id, added, changed, visible, pending)
          SELECT id, added, clock_timestamp(), visible, visible FROM current_offers
          WHERE visible OR EXISTS (SELECT FROM torob_offers WHERE offer_id=current_offers.id)
        ON CONFLICT (offer_id) DO UPDATE SET
          changed=EXCLUDED.changed, visible=EXCLUDED.visible,
          pending=true, revision=tracked.revision+1
        WHERE tracked.pending OR tracked.visible OR EXCLUDED.visible
      `);
    }

    await client.query("UPDATE torob_dispatch SET enabled=$1, token=$2 WHERE singleton", [enabled, token]);
    return true;
  });
}

export async function pendingTorobOffers(page: number) {
  const pageSize = 50;
  const { rows } = await db().query<{
    offer_id: string; product_id: string; title: string; sku: string;
    attributes: string; options: string; visible: boolean; changed: Date;
  }>(`
    SELECT t.offer_id, o.product_id, p.title, o.sku, p.attributes, o.options, t.visible, t.changed
    FROM torob_offers t JOIN offers o ON o.id=t.offer_id JOIN products p ON p.id=o.product_id
    WHERE t.pending ORDER BY t.changed,t.offer_id LIMIT $1 OFFSET $2
  `, [paginationLimit(pageSize), BigInt(page - 1) * BigInt(pageSize)]);
  return {
    items: rows.slice(0, pageSize).map(({ attributes, options, ...item }) => ({
      ...item,
      attributes: JSON.parse(attributes) as Product["attributes"],
      options: JSON.parse(options) as Record<string, string>,
    })),
    nextPages: nextPageCount(rows.length, pageSize),
  };
}
