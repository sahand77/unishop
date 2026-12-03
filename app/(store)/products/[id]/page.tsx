import { cache } from "react";
import { publicUrl } from "@/lib/public-url";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProductDetail } from "@/components/product-detail";
import { ProductCards } from "@/components/product-cards";
import { categories,product,relatedProducts } from "@/lib/catalog";
import { categoryPath } from "@/lib/category-tree";
import { productStructuredData } from "@/lib/product-structured-data";
import { productUrl } from "@/lib/product-url";
import { storeName } from "@/lib/store-settings";

type PageProps = { params: Promise<{ id: string }>; searchParams: Promise<{ offer?: string | string[] }> };
const publishedProduct = cache(async (id: string) => {
  const item = await product(id,true);
  if (!item) notFound();
  return item;
});

export async function generateMetadata({ params }: PageProps) {
  const item = await publishedProduct((await params).id);
  const description = item.description.trim().replace(/\s+/g," ");
  return {
    title: item.title,
    alternates: { canonical: publicUrl(productUrl(item.id)) },
    description: description.length > 180
      ? description.slice(0,180).replace(/\s+\S*$/,"") + "…"
      : description || `مشخصات، قیمت و موجودی ${item.title} در ${await storeName()}.`,
  };
}

export default async function ProductPage({ params, searchParams }: PageProps) {
  const requestedOffer = (await searchParams).offer;
  const item = await publishedProduct((await params).id);
  const [groups,related] = await Promise.all([categories(),relatedProducts(item.id,item.categoryId)]);
  const path = categoryPath(groups,item.categoryId);
  const category = path.at(-1);
  const active = item.offers.filter(offer => offer.active);
  const initialOffer = active.find(offer => offer.id === requestedOffer)?.id;
  const offers = active.map((offer) => ({
    ...offer, stock: offer.stock-offer.reserved, reserved: 0, sku: "",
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
