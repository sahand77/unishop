import { offerMedia } from "./product-media";
import { effectivePrice } from "./product-pricing";
import { productUrl } from "./product-url";
import { publicUrl } from "./public-url";
import type { Offer, Product } from "./shared";

const schema = "https://schema.org";
const variationProperties = new Map([
  ["رنگ","color"], ["color","color"], ["colour","color"],
  ["سایز","size"], ["اندازه","size"], ["size","size"],
  ["جنس","material"], ["material","material"],
  ["طرح","pattern"], ["pattern","pattern"],
]);

export function productStructuredData(product: Product, offers: Offer[]) {
  const url = publicUrl(productUrl(product.id));
  const image = product.image || product.gallery.find(item => item.kind === "image")?.url;
  const description = product.description || undefined;
  const common = { name:product.title, description, image:image ? publicUrl(image) : undefined };

  function listing(offer: Offer, url: string) {
    return {
      "@type":"Offer", url, price:effectivePrice(offer) * 10, priceCurrency:"IRR",
      availability:`${schema}/${offer.stock > offer.reserved ? "InStock" : "OutOfStock"}`,
    };
  }

  if (product.kind === "simple" || !offers.length) {
    const offer = offers[0];
    const photo = offer?.image && offerMedia(product.gallery,offer.image).kind === "image" ? publicUrl(offer.image) : common.image;
    return { "@type":"Product", ...common, image:photo, url, sku:offer?.sku || undefined, offers:offer && listing(offer,url) };
  }

  const attributes = product.attributes.map(attribute => ({
    ...attribute, property:variationProperties.get(attribute.name.trim().toLowerCase()),
  }));
  const variesBy = [...new Set(attributes.flatMap(attribute => attribute.property ? [`${schema}/${attribute.property}`] : []))];
  return {
    "@type":"ProductGroup", ...common, url, productGroupID:product.id,
    variesBy:variesBy.length ? variesBy : undefined,
    hasVariant:offers.map(offer => {
      const variantUrl = publicUrl(productUrl(product.id,offer.id));
      const options = attributes.flatMap(attribute => {
        const value = attribute.values.find(value => value.id === offer.options[attribute.id]);
        return value ? [{ name:attribute.name, property:attribute.property, value:value.name }] : [];
      });
      const name = [product.title,...options.map(option => option.value)].join(" - ");
      const properties = Object.fromEntries(options.flatMap(option => option.property ? [[option.property,option.value]] : []));
      const additionalProperty = options.filter(option => !option.property)
        .map(({ name,value }) => ({ "@type":"PropertyValue", name, value }));
      return {
        "@type":"Product", name, url:variantUrl, sku:offer.sku || undefined,
        description:description ? `${name} — ${description}` : undefined,
        image:offer.image && offerMedia(product.gallery,offer.image).kind === "image" ? publicUrl(offer.image) : common.image,
        ...properties, additionalProperty:additionalProperty.length ? additionalProperty : undefined,
        offers:listing(offer,variantUrl),
      };
    }),
  };
}
