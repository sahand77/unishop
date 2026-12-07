import { createHash } from "node:crypto";
import { access } from "node:fs/promises";
import { join } from "node:path";
import { basalamMediaUrl, offerMedia, type ProductMedia } from "./product-media";
import { storeUpload, uploadsDir } from "./uploads";

const formats = { image:["jpg","png","webp"], video:["mp4","webm"] };

async function copyMedia({ url, kind }: ProductMedia) {
  const id = createHash("sha256").update(url).digest("hex").slice(0,36);
  for (const format of formats[kind]) {
    const name = `${id}.${format}`;
    const path = join(/* turbopackIgnore: true */ uploadsDir(),name);
    if (await access(path).then(() => true, () => false)) return `/uploads/${name}`;
  }
  const signal = AbortSignal.timeout(kind === "video" ? 60000 : 20000);
  const response = await fetch(url,{ cache:"no-store", redirect:"error", signal });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error(`Media download HTTP ${response.status}`);
  }
  const maxBytes = (kind === "video" ? 100 : 25) * 1024 * 1024;
  const media = await storeUpload(response.body,signal,{ id, kind, maxBytes });
  if (!media) throw new Error("Incomplete media");
  return media.url;
}

export async function localizeBasalamMedia(
  image: string, gallery: ProductMedia[] = [], offerImages: string[] = [],
) {
  const cover: ProductMedia = { kind:"image", url:image };
  const sources = [cover,...gallery,...offerImages.map(url => offerMedia(gallery,url))];
  const copies = new Map<string,string>();
  for (const source of sources) {
    const key = `${source.kind}:${source.url}`;
    if (!basalamMediaUrl(source.url) || copies.has(key)) continue;
    try {
      copies.set(key,await copyMedia(source));
    } catch (cause) {
      const label = source.kind === "video" ? "ویدئو" : "عکس";
      throw new Error(`کپی ${label} از باسلام انجام نشد. دوباره تلاش کنید.`,{ cause });
    }
  }
  const localUrl = ({ kind, url }: ProductMedia) => copies.get(`${kind}:${url}`) ?? url;
  return {
    image:localUrl(cover),
    gallery:gallery.map(entry => ({ ...entry,url:localUrl(entry) }))
      .filter((entry,index,items) => items.findIndex(item => item.url === entry.url) === index),
    offerImages:offerImages.map(url => localUrl(offerMedia(gallery,url))),
    changed:copies.size > 0,
  };
}
