import { linkSync, lstatSync, mkdirSync, readdirSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { nextPageCount, paginationLimit } from "./pagination";
import { mediaFormats, uploadedMediaExtension, type ProductMedia } from "./product-media";

type MediaRow = { name: string; kind: ProductMedia["kind"]; saved_at: number };
type MediaCursor = [savedAt: number, name: string];
const pageSize = 24;
const indexVersion = 1;

function transaction<T>(db: DatabaseSync, run: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = run();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    try { db.exec("ROLLBACK"); } catch { /* SQLite may already have rolled back. */ }
    throw error;
  }
}

function updateIndex(db: DatabaseSync, directory: string, rebuild: boolean) {
  const version = () => db.prepare("PRAGMA user_version").get()?.user_version;
  if (!rebuild && version() === indexVersion) return;
  transaction(db, () => {
    const current = version();
    if (current !== 0 && current !== indexVersion) throw new Error("Unsupported media index version");
    if (!rebuild && current === indexVersion) return;

    db.exec(`
      CREATE TABLE IF NOT EXISTS media (
        name TEXT PRIMARY KEY NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('image', 'video')),
        saved_at REAL NOT NULL
      );
      CREATE INDEX IF NOT EXISTS media_by_date ON media(saved_at DESC, name DESC, kind);
      CREATE INDEX IF NOT EXISTS media_by_kind ON media(kind, saved_at DESC, name DESC);
      DELETE FROM media;
    `);
    const insert = db.prepare("INSERT INTO media (name, kind, saved_at) VALUES (?, ?, ?)");
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const format = uploadedMediaExtension(entry.name);
      if (!entry.isFile() || !format) continue;
      const info = lstatSync(join(directory, entry.name), { throwIfNoEntry: false });
      if (info?.isFile()) insert.run(entry.name, mediaFormats[format].startsWith("video/") ? "video" : "image", info.mtimeMs);
    }
    db.exec(`PRAGMA user_version = ${indexVersion}`);
  });
}

function withIndex<T>(directory: string, run: (db: DatabaseSync) => T, rebuild = false): T {
  mkdirSync(directory, { recursive: true });
  const db = new DatabaseSync(join(directory, ".unishop-media.sqlite"));
  try {
    db.exec("PRAGMA busy_timeout = 5000");
    updateIndex(db, directory, rebuild);
    return run(db);
  } finally {
    db.close();
  }
}

export function rebuildMediaIndex(directory: string) {
  withIndex(directory, () => undefined, true);
}

export function publishIndexedMedia(directory: string, temporary: string, name: string,
  kind: ProductMedia["kind"], reuseExisting: boolean) {
  const destination = join(directory, name);
  withIndex(directory, db => {
    let linked = false;
    try {
      transaction(db, () => {
        try {
          linkSync(temporary, destination);
          linked = true;
        } catch (error) {
          if (!reuseExisting || (error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
        }
        const info = lstatSync(destination);
        if (!info.isFile()) throw new Error("Invalid media file");
        db.prepare("INSERT OR IGNORE INTO media (name, kind, saved_at) VALUES (?, ?, ?)")
          .run(name, kind, info.mtimeMs);
      });
    } catch (error) {
      if (linked) unlinkSync(destination);
      throw error;
    }
  });
}

export function parseMediaCursor(value: string): MediaCursor | null {
  if (value.length > 100) return null;
  try {
    const cursor: unknown = JSON.parse(value);
    if (Array.isArray(cursor) && cursor.length === 2 && typeof cursor[0] === "number"
      && Number.isFinite(cursor[0]) && typeof cursor[1] === "string" && uploadedMediaExtension(cursor[1])) {
      return [cursor[0], cursor[1]];
    }
  } catch {
    return null;
  }
  return null;
}

export function listIndexedMedia(directory: string, imagesOnly: boolean, cursor: MediaCursor | null) {
  return withIndex(directory, db => {
    const filters = [];
    if (imagesOnly) filters.push("kind = 'image'");
    if (cursor) filters.push("(saved_at, name) < (?, ?)");
    const rows = db.prepare(`
      SELECT name, kind, saved_at FROM media
      ${filters.length ? "WHERE " + filters.join(" AND ") : ""}
      ORDER BY saved_at DESC, name DESC LIMIT ?
    `).all(...(cursor ?? []), paginationLimit(pageSize)) as MediaRow[];
    const items = rows.slice(0, pageSize).map(({ name, kind }): ProductMedia => ({ url: `/uploads/${name}`, kind }));
    const nextCursors = Array.from({ length: nextPageCount(rows.length, pageSize) }, (_, index) => {
      const last = rows[(index + 1) * pageSize - 1];
      return JSON.stringify([last.saved_at, last.name]);
    });
    return { items, nextCursor: nextCursors[0] ?? null, nextCursors };
  });
}
