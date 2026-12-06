export type ProductMedia = { kind: "image"; url: string; alt?: string } | { kind: "video"; url: string };

export function productImageAlt(product: { image: string; imageAlt?: string; gallery: ProductMedia[] }, url: string) {
  const entry = product.gallery.find(item => item.url === url);
  return (url === product.image ? product.imageAlt : undefined) || (entry?.kind === "image" ? entry.alt : undefined);
}

export function offerMedia(gallery: ProductMedia[], url: string): ProductMedia {
  return gallery.find(item => item.url === url)
    ?? { kind: /\.(mp4|webm)(?:[?#]|$)/i.test(url) ? "video" : "image", url };
}

export function productMedia(image: string, gallery: ProductMedia[], offerImages: string[]) {
  const media = new Map<string, ProductMedia>();
  const first = gallery[0];
  if (first?.kind === "video") media.set(first.url, first);
  if (image) media.set(image, { kind: "image", url: image });
  for (const item of gallery) media.set(item.url, item);
  for (const url of offerImages) {
    if (url && !media.has(url)) media.set(url, offerMedia(gallery, url));
  }
  return media;
}

export const mediaFormats = {
  jpg: "image/jpeg", png: "image/png", webp: "image/webp",
  mp4: "video/mp4", webm: "video/webm",
};

export function uploadedMediaExtension(file: string) {
  return /^[a-f0-9-]{36}\.(jpg|png|webp|mp4|webm)$/.exec(file)?.[1] as keyof typeof mediaFormats | undefined;
}

export function isOptimizableProductImage(src: string) {
  return /^\/(uploads|demo)\/[a-z0-9-]+\.(jpe?g|png|webp)$/.test(src);
}

export function basalamMediaUrl(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 500) return false;
  const url = URL.parse(value);
  return url?.protocol === "https:" && url.hostname.endsWith(".basalam.com") && !url.username && !url.password && !url.port;
}
