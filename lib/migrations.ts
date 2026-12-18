import { transaction } from "./db";

export async function migrate() {
  await transaction(async (client) => {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY);
    `);
    const { rows } = await client.query<{ version: number }>("SELECT version FROM schema_migrations");
    const versions = new Set(rows.map((row) => row.version));
    if (!versions.has(1)) await client.query(`
      CREATE TABLE admins (id TEXT PRIMARY KEY, username TEXT UNIQUE NOT NULL, password TEXT NOT NULL);
      CREATE TABLE sessions (token TEXT PRIMARY KEY, admin_id TEXT REFERENCES admins(id) NOT NULL, expires BIGINT NOT NULL);
      CREATE TABLE categories (id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL);
      CREATE TABLE products (
        id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL, category_id TEXT REFERENCES categories(id),
        kind TEXT NOT NULL CHECK(kind IN ('simple','variable')), status TEXT NOT NULL CHECK(status IN ('draft','published')),
        image TEXT NOT NULL, attributes TEXT NOT NULL, updated BIGINT NOT NULL,
        sequence BIGINT GENERATED ALWAYS AS IDENTITY
      );
      CREATE TABLE offers (
        id TEXT PRIMARY KEY, product_id TEXT NOT NULL REFERENCES products(id), options TEXT NOT NULL, combination TEXT NOT NULL,
        price INTEGER NOT NULL CHECK(price >= 0), stock INTEGER NOT NULL CHECK(stock >= 0),
        reserved INTEGER NOT NULL DEFAULT 0 CHECK(reserved >= 0 AND reserved <= stock),
        weight INTEGER NOT NULL CHECK(weight >= 0), sku TEXT NOT NULL, image TEXT NOT NULL,
        active INTEGER NOT NULL, archived INTEGER NOT NULL DEFAULT 0,
        sequence BIGINT GENERATED ALWAYS AS IDENTITY
      );
      CREATE INDEX offers_by_product ON offers(product_id);
      CREATE UNIQUE INDEX active_combinations ON offers(product_id, combination) WHERE archived = 0;
      CREATE UNIQUE INDEX active_skus ON offers(sku) WHERE archived = 0;
      CREATE TABLE shipping (
        id TEXT PRIMARY KEY, priority INTEGER NOT NULL, config TEXT NOT NULL,
        sequence BIGINT GENERATED ALWAYS AS IDENTITY
      );
      CREATE TABLE orders (
        id TEXT PRIMARY KEY, attempt TEXT UNIQUE NOT NULL, secret TEXT NOT NULL, customer TEXT NOT NULL, quote TEXT NOT NULL,
        amount BIGINT NOT NULL, authority TEXT UNIQUE, mode TEXT NOT NULL, status TEXT NOT NULL,
        reference TEXT, message TEXT, created BIGINT NOT NULL, request_started BIGINT NOT NULL
      );
      INSERT INTO schema_migrations VALUES (1);
    `);
    if (!versions.has(2)) await client.query(`
      ALTER TABLE products ADD COLUMN gallery JSONB NOT NULL DEFAULT '[]'::jsonb;
      INSERT INTO schema_migrations VALUES (2);
    `);
    if (!versions.has(3)) await client.query(`
      CREATE TABLE customers (id TEXT PRIMARY KEY, mobile TEXT UNIQUE NOT NULL);
      CREATE TABLE customer_sessions (token TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(id), expires BIGINT NOT NULL, mode TEXT NOT NULL);
      CREATE TABLE login_codes (id TEXT PRIMARY KEY, mobile TEXT NOT NULL, hash TEXT NOT NULL, expires BIGINT NOT NULL, created BIGINT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, used BOOLEAN NOT NULL DEFAULT false, ready BOOLEAN NOT NULL DEFAULT false, mode TEXT NOT NULL);
      CREATE INDEX login_codes_mobile_created ON login_codes(mobile, created);
      CREATE INDEX login_codes_created ON login_codes(created);
      INSERT INTO schema_migrations VALUES (3);
    `);
    if (!versions.has(4)) await client.query(`
      ALTER TABLE customer_sessions DROP COLUMN mode;
      ALTER TABLE login_codes DROP COLUMN mode;
      INSERT INTO schema_migrations VALUES (4);
    `);
    if (!versions.has(5)) await client.query(`
      ALTER TABLE orders ADD COLUMN customer_id TEXT REFERENCES customers(id), ADD COLUMN tracking_code TEXT;
      CREATE INDEX orders_customer_created ON orders(customer_id,created DESC);
      CREATE TABLE customer_addresses (id TEXT PRIMARY KEY, customer_id TEXT NOT NULL REFERENCES customers(id), recipient JSONB NOT NULL);
      CREATE INDEX addresses_customer ON customer_addresses(customer_id);
      INSERT INTO schema_migrations VALUES (5);
    `);
    if (!versions.has(6)) await client.query(`
      ALTER TABLE orders ADD COLUMN fulfillment_status TEXT NOT NULL DEFAULT 'awaiting_confirmation'
        CHECK (fulfillment_status IN ('awaiting_confirmation', 'awaiting_shipment', 'shipped'));
      UPDATE orders SET fulfillment_status='shipped'
        WHERE status='paid' AND NULLIF(BTRIM(tracking_code), '') IS NOT NULL;
      INSERT INTO schema_migrations VALUES (6);
    `);
    if (!versions.has(7)) await client.query(`
      ALTER TABLE orders DROP CONSTRAINT orders_fulfillment_status_check,
        ADD CONSTRAINT orders_fulfillment_status_check
          CHECK (fulfillment_status IN ('awaiting_confirmation', 'awaiting_shipment', 'shipped', 'canceled'));
      INSERT INTO schema_migrations VALUES (7);
    `);
    if (!versions.has(8)) await client.query(`
      CREATE TABLE store_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      INSERT INTO schema_migrations VALUES (8);
    `);
    if (!versions.has(9)) await client.query(`
      ALTER TABLE categories ADD COLUMN parent_id TEXT REFERENCES categories(id),
        ADD CONSTRAINT categories_not_own_parent CHECK (parent_id <> id);
      CREATE INDEX categories_by_parent ON categories(parent_id);
      INSERT INTO schema_migrations VALUES (9);
    `);
    if (!versions.has(10)) await client.query(`
      ALTER TABLE orders ADD COLUMN merchant_id TEXT;
      INSERT INTO schema_migrations VALUES (10);
    `);
    if (!versions.has(11)) await client.query(`
      CREATE TABLE discounts (
        code TEXT PRIMARY KEY CHECK (code ~ '^[A-Z0-9_-]{1,32}$'),
        kind TEXT NOT NULL CHECK (kind IN ('percent', 'fixed')),
        value INTEGER NOT NULL CHECK (value BETWEEN 1 AND 1000000000 AND (kind <> 'percent' OR value <= 100)),
        active BOOLEAN NOT NULL DEFAULT TRUE
      );
      INSERT INTO schema_migrations VALUES (11);
    `);
    if (!versions.has(12)) await client.query(`
      ALTER TABLE discounts
        ADD COLUMN min_subtotal INTEGER CHECK (min_subtotal BETWEEN 1 AND 1000000000),
        ADD COLUMN max_discount INTEGER CHECK (max_discount IS NULL OR (kind = 'percent' AND max_discount BETWEEN 1 AND 1000000000));
      INSERT INTO schema_migrations VALUES (12);
    `);
    if (!versions.has(13)) await client.query(`
      ALTER TABLE offers ADD COLUMN sale_price INTEGER CHECK (sale_price > 0 AND sale_price < price);
      INSERT INTO schema_migrations VALUES (13);
    `);
    if (!versions.has(14)) await client.query(`
      UPDATE orders SET fulfillment_status='canceled'
        WHERE status='canceled' AND fulfillment_status='awaiting_confirmation';
      INSERT INTO schema_migrations VALUES (14);
    `);
    if (!versions.has(15)) await client.query(`
      CREATE TABLE torob_dispatch (singleton BOOLEAN PRIMARY KEY CHECK(singleton), next_send TIMESTAMPTZ NOT NULL);
      INSERT INTO torob_dispatch VALUES (true,now());
      CREATE TABLE torob_offers (
        offer_id TEXT PRIMARY KEY REFERENCES offers(id) ON DELETE CASCADE,
        added TIMESTAMPTZ NOT NULL, changed TIMESTAMPTZ NOT NULL,
        visible BOOLEAN NOT NULL, pending BOOLEAN NOT NULL, revision BIGINT NOT NULL DEFAULT 1
      );
      CREATE INDEX torob_pending ON torob_offers(changed,offer_id) WHERE pending;
      INSERT INTO torob_offers (offer_id,added,changed,visible,pending)
        SELECT o.id,to_timestamp(p.updated/1000.0),to_timestamp(p.updated/1000.0),
          p.status='published' AND o.active=1 AND o.archived=0,false
        FROM offers o JOIN products p ON p.id=o.product_id;
      CREATE FUNCTION torob_track_offers() RETURNS trigger LANGUAGE plpgsql AS $$
      DECLARE product_key TEXT; offer_key TEXT;
      BEGIN
        IF TG_TABLE_NAME='products' THEN product_key := NEW.id;
        ELSE product_key := NEW.product_id; offer_key := NEW.id;
        END IF;
        INSERT INTO torob_offers AS t (offer_id,added,changed,visible,pending)
          SELECT o.id,now(),clock_timestamp(),p.status='published' AND o.active=1 AND o.archived=0,
            p.status='published' AND o.active=1 AND o.archived=0
          FROM offers o JOIN products p ON p.id=o.product_id
          WHERE p.id=product_key AND (offer_key IS NULL OR o.id=offer_key)
          ON CONFLICT(offer_id) DO UPDATE SET changed=excluded.changed,visible=excluded.visible,
            pending=t.pending OR t.visible OR excluded.visible,revision=t.revision+1;
        RETURN NULL;
      END; $$;
      CREATE TRIGGER torob_offer_change AFTER INSERT OR UPDATE ON offers FOR EACH ROW EXECUTE FUNCTION torob_track_offers();
      CREATE TRIGGER torob_product_change AFTER UPDATE ON products FOR EACH ROW EXECUTE FUNCTION torob_track_offers();
      CREATE FUNCTION torob_category_change() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        UPDATE torob_offers t SET pending=true,changed=clock_timestamp(),revision=revision+1
          FROM offers o JOIN products p ON p.id=o.product_id
          WHERE t.offer_id=o.id AND t.visible AND p.category_id=NEW.id;
        RETURN NULL;
      END; $$;
      CREATE TRIGGER torob_category_change AFTER UPDATE OF name ON categories
        FOR EACH ROW WHEN (OLD.name IS DISTINCT FROM NEW.name) EXECUTE FUNCTION torob_category_change();
      INSERT INTO schema_migrations VALUES (15);
    `);
    if (!versions.has(16)) await client.query(`
      ALTER TABLE torob_dispatch ADD COLUMN enabled BOOLEAN NOT NULL DEFAULT false, ADD COLUMN token TEXT;
      ALTER TABLE torob_dispatch ADD CHECK (NOT enabled OR token IS NOT NULL);
      CREATE FUNCTION torob_is_enabled() RETURNS boolean LANGUAGE sql STABLE AS $$
        SELECT enabled FROM torob_dispatch WHERE singleton
      $$;
      DROP TRIGGER torob_offer_change ON offers;
      DROP TRIGGER torob_product_change ON products;
      DROP TRIGGER torob_category_change ON categories;
      CREATE TRIGGER torob_offer_change AFTER INSERT OR UPDATE ON offers FOR EACH ROW
        WHEN (torob_is_enabled()) EXECUTE FUNCTION torob_track_offers();
      CREATE TRIGGER torob_product_change AFTER UPDATE ON products FOR EACH ROW
        WHEN (torob_is_enabled()) EXECUTE FUNCTION torob_track_offers();
      CREATE TRIGGER torob_category_change AFTER UPDATE OF name ON categories FOR EACH ROW
        WHEN (OLD.name IS DISTINCT FROM NEW.name AND torob_is_enabled()) EXECUTE FUNCTION torob_category_change();
      INSERT INTO schema_migrations VALUES (16);
    `);
    if (!versions.has(17)) await client.query(`
      ALTER TABLE products ADD COLUMN image_alt TEXT NOT NULL DEFAULT '';
      INSERT INTO schema_migrations VALUES (17);
    `);
    if (!versions.has(18)) await client.query(`
      ALTER TABLE orders
        ADD COLUMN payment_provider TEXT NOT NULL DEFAULT 'zarinpal' CHECK (payment_provider IN ('zarinpal','digipay')),
        ADD COLUMN payment_redirect TEXT,
        ADD COLUMN payment_tracking TEXT,
        ADD COLUMN payment_delivered BOOLEAN NOT NULL DEFAULT false;
      INSERT INTO schema_migrations VALUES (18);
    `);
    if (!versions.has(19)) await client.query(`
      UPDATE offers SET reserved=0 WHERE reserved<>0;
      ALTER TABLE offers DROP COLUMN reserved;
      INSERT INTO schema_migrations VALUES (19);
    `);
    if (!versions.has(20)) await client.query(`
      ALTER TABLE orders DROP CONSTRAINT orders_payment_provider_check;
      ALTER TABLE orders ADD CONSTRAINT orders_payment_provider_check
        CHECK (payment_provider IN ('zarinpal','digipay','torobpay'));
      INSERT INTO schema_migrations VALUES (20);
    `);
    if (!versions.has(21)) await client.query(`
      ALTER TABLE products
        ADD COLUMN basalam_url TEXT NOT NULL DEFAULT '',
        ADD COLUMN alternative_purchase_url TEXT,
        ADD COLUMN alternative_purchase_type TEXT,
        ADD CHECK ((alternative_purchase_url IS NULL) = (alternative_purchase_type IS NULL)
          AND alternative_purchase_type IN ('installment', 'cheaper'));
      INSERT INTO schema_migrations VALUES (21);
    `);
    if (!versions.has(22)) await client.query(`
      ALTER TABLE products
        ADD COLUMN seo_title TEXT NOT NULL DEFAULT '',
        ADD COLUMN seo_description TEXT NOT NULL DEFAULT '';
      ALTER TABLE categories ADD COLUMN seo_specs TEXT NOT NULL DEFAULT '';
      INSERT INTO schema_migrations VALUES (22);
    `);
    if (!versions.has(23)) await client.query(`
      CREATE TABLE shopping_carts (
        id TEXT PRIMARY KEY,
        customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
        revision BIGINT NOT NULL,
        items JSONB NOT NULL,
        updated TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
      );
      CREATE INDEX shopping_carts_nonempty_updated ON shopping_carts (updated DESC, id DESC)
        WHERE jsonb_array_length(items) > 0;
      INSERT INTO schema_migrations VALUES (23);
    `);
    if (!versions.has(24)) await client.query(`
      ALTER TABLE orders DROP CONSTRAINT orders_payment_provider_check;
      ALTER TABLE orders ADD CONSTRAINT orders_payment_provider_check
        CHECK (payment_provider IN ('zarinpal','digipay','torobpay','zibal'));
      INSERT INTO schema_migrations VALUES (24);
    `);
  });
}
