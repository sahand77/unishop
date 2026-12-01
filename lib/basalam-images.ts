import { createHash } from "node:crypto";
import { access } from "node:fs/promises";
import { join } from "node:path";
import { basalamMediaUrl, type ProductMedia } from "./product-media";
import { storeUpload, uploadsDir } from "./uploads";

async function copyImage(url: string) {
  const id = createHash("sha256").update(url).digest("hex").slice(0,36);
  for (const format of ["jpg","png","webp"]) {
    const name = `${id}.${format}`;
    const path = join(/* turbopackIgnore: true */ uploadsDir(),name);
    if (await access(path).then(() => true, () => false)) return `/uploads/${name}`;
  }
  const signal = AbortSignal.timeout(20000);
  const response = await fetch(url,{ cache:"no-store", redirect:"error", signal });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new Error(`Image download HTTP ${response.status}`);
  }
  const media = await storeUpload(response.body,signal,id);
  if (!media) throw new Error("Incomplete image");
  return media.url;
}

export async function localizeBasalamImages(
  image: string, gallery: ProductMedia[] = [], offerImages: string[] = [],
) {
  const videos = new Set(gallery.filter(entry => entry.kind === "video").map(entry => entry.url));
  const sources = new Set([
    image,
    ...gallery.filter(entry => entry.kind === "image").map(entry => entry.url),
    ...offerImages.filter(url => !videos.has(url)),
  ].filter(basalamMediaUrl));
  const copies = new Map<string,string>();
  for (const url of sources) {
    try {
      copies.set(url,await copyImage(url));
    } catch (cause) {
      throw new Error("کپی عکس از باسلام انجام نشد. دوباره تلاش کنید.",{ cause });
    }
  }
  return {
    image:copies.get(image) ?? image,
    gallery:gallery.map(entry => entry.kind === "image" ? { ...entry,url:copies.get(entry.url) ?? entry.url } : entry)
      .filter((entry,index,items) => items.findIndex(item => item.url === entry.url) === index),
    offerImages:offerImages.map(url => videos.has(url) ? url : copies.get(url) ?? url),
    changed:copies.size > 0,
  };
}
