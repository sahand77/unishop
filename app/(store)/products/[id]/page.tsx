import { cache } from "react";
import { publicUrl } from "@/lib/public-url";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProductDetail } from "@/components/product-detail";
import { ProductCards } from "@/components/product-cards";
import { categories,product,relatedProducts } from "@/lib/catalog";
import { categoryPath } from "@/lib/category-tree";
import { productMedia } from "@/lib/product-media";
import { effectivePrice, startingPrice } from "@/lib/product-pricing";
import { productStructuredData } from "@/lib/product-structured-data";
import { productUrl } from "@/lib/product-url";
import { productSearchMetadata } from "@/lib/product-seo";
import { storeName } from "@/lib/store-settings";

type PageProps = { params: Promise<{ id: string }>; searchParams: Promise<{ offer?: string | string[] }> };
const publishedProduct = cache(async (id: string) => {
  const item = await product(id,true);
  if (!item) notFound();
  return item;
});

export async function generateMetadata({ params }: PageProps) {
  const item = await publishedProduct((await params).id);
  return {
    ...productSearchMetadata(item.title,item.description,await storeName(),item.seoTitle,item.seoDescription),
    alternates: { canonical: publicUrl(productUrl(item.id)) },
  };
}

export default async function ProductPage({ params, searchParams }: PageProps) {
  const requestedOffer = (await searchParams).offer;
  const item = await publishedProduct((await params).id);
  const [groups,related] = await Promise.all([categories(),relatedProducts(item.id,item.categoryId)]);
  const path = categoryPath(groups,item.categoryId);
  const category = path.at(-1);
  const active = item.offers.filter(offer => offer.active);
  const selectedOffer = active.find(offer => offer.id === requestedOffer);
  const initialOffer = selectedOffer?.id;
  const variant = item.kind === "variable" ? selectedOffer : undefined;
  const availableOffers = active.filter(offer => offer.stock > 0);
  const pricedOffer = item.kind === "simple" ? active[0]
    : variant ?? startingPrice(availableOffers.length ? availableOffers : active).offer;
  const variantNames = variant ? item.attributes.flatMap(attribute => {
    const value = attribute.values.find(value => value.id === variant.options[attribute.id]);
    return value ? [value.name] : [];
  }) : [];
  const media = productMedia(item.image,item.gallery,active.map(offer => offer.image));
  const preferredImage = media.get((item.kind === "simple" ? pricedOffer : variant)?.image ?? "");
  const image = preferredImage?.kind === "image" ? preferredImage
    : [...media.values()].find(media => media.kind === "image");
  const offers = active.map((offer) => ({
    ...offer, sku: "",
  }));
  const breadcrumbs = [
    { name:"فروشگاه", href:"/" },
    ...path.map(group => ({ name:group.name, href:`/?category=${encodeURIComponent(group.id)}` })),
    { name:item.title, href:productUrl(item.id) },
  ];
  const structuredData = { "@context":"https://schema.org", "@graph":[
    productStructuredData(item,active),
    { "@type":"BreadcrumbList", itemListElement:breadcrumbs.map(({ name,href },index) => ({
      "@type":"ListItem", position:index + 1, name, item:publicUrl(href),
    })) },
  ] };
  return <main className="wrap product-page flow">
    <meta name="product_id" content={variant?.id ?? item.id}/>
    <meta name="product_name" content={[item.title,...variantNames].join(" - ")}/>
    {image && <meta property="og:image" content={publicUrl(image.url)}/>}
    {pricedOffer && <>
      <meta name="product_price" content={String(effectivePrice(pricedOffer))}/>
      <meta name="product_old_price" content={String(pricedOffer.price)}/>
    </>}
    <meta name="availability" content={pricedOffer && pricedOffer.stock > 0 ? "instock" : "outofstock"}/>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g,"\\u003c") }}/>
    <nav className="breadcrumbs" aria-label="مسیر صفحه">
      {breadcrumbs.slice(0,-1).map(({ name,href }) => <Link key={href} href={href === "/" ? href : `${href}#products`}>{name}</Link>)}
      <span aria-current="page">{item.title}</span>
    </nav>
    <ProductDetail key={JSON.stringify([item.id,initialOffer])} initialOffer={initialOffer} product={{ ...item, offers }} category={category?.name} storeName={await storeName()}/>
    {related.length > 0 && <section className="pdp-related" aria-labelledby="related-products">
      <header className="section-head"><h2 id="related-products">کالاهای دیگر فروشگاه</h2><Link href="/#products">مشاهدهٔ همه</Link></header>
      <ProductCards items={related} groups={groups}/>
    </section>}
  </main>;
}
