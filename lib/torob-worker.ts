import { db } from "./db";
import { offerUrl } from "./torob";

export async function dispatchTorobBatch(token: string) {
  const { rows } = await db().query<{ offer_id: string; product_id: string; revision: string }>(`
    WITH slot AS (
      UPDATE torob_dispatch SET next_send=clock_timestamp()+interval '12 seconds'
      WHERE next_send <= clock_timestamp() AND EXISTS (SELECT FROM torob_offers WHERE pending)
      RETURNING singleton
    )
    SELECT t.offer_id,o.product_id,t.revision FROM slot,torob_offers t JOIN offers o ON o.id=t.offer_id
      WHERE t.pending ORDER BY t.changed,t.offer_id LIMIT 100`);
  if (!rows.length) return;
  try {
    const response = await fetch("https://api.torob.com/update/webhook/v1/",{
      method: "POST", redirect: "error", signal: AbortSignal.timeout(8000),
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ items: rows.map(row => ({
        page_unique: row.offer_id, page_url: offerUrl(row.product_id,row.offer_id),
      })) }),
    });
    if (!response.ok || (await response.json()).message !== "success") throw new Error("HTTP " + response.status);
    await db().query(`UPDATE torob_offers t SET pending=false
      FROM unnest($1::text[],$2::bigint[]) AS sent(id,revision)
      WHERE t.offer_id=sent.id AND t.revision=sent.revision`,[rows.map(r => r.offer_id),rows.map(r => r.revision)]);
  } catch (error) {
    await db().query("UPDATE torob_dispatch SET next_send=clock_timestamp()+interval '1 minute'");
    throw error;
  }
}

export function startTorobWorker(token: string) {
  async function tick() {
    try { await dispatchTorobBatch(token); }
    catch (error) { console.error("Torob webhook:",error instanceof Error ? error.message : "dispatch failed"); }
    setTimeout(tick,4000).unref();
  }
  void tick();
}
