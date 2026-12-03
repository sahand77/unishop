export function productUrl(productId: string, offerId?: string) {
  const path = `/products/${encodeURIComponent(productId)}`;
  return offerId ? `${path}?offer=${encodeURIComponent(offerId)}` : path;
}
