import { cache } from "react";
import { notFound } from "next/navigation";
import { publicUrl } from "@/lib/public-url";
import Image from "next/image";
import Link from "next/link";
import { ArrowDownLeft, ArrowLeft, PackageCheck, ShieldCheck, ShoppingBag, Truck } from "lucide-react";
import { ProductCards } from "@/components/product-cards";
import { ProductPagination } from "@/components/product-pagination";
import { categories,featuredProduct,parseProductPage,productPage } from "@/lib/catalog";
import { categoryPath } from "@/lib/category-tree";
import { isOptimizableProductImage } from "@/lib/product-media";
import { defaultStoreDescription, defaultStoreTitle, homeSeo, storeName } from "@/lib/store-settings";

export const dynamic = "force-dynamic";

type PageProps = { searchParams: Promise<{ category?: string | string[]; q?: string | string[]; page?: string | string[] }> };
const loadItems = cache(async (page: number, category: string, search: string) => {
  const result = await productPage(page,true,category,search);
  if (page > 1 && !result.items.length) notFound();
  return result;
});
const loadCategories = cache(categories);
const loadFeaturedProduct = cache(featuredProduct);

function catalogUrl(category: string, search: string, page = 1) {
  const query = new URLSearchParams();
  if (category) query.set("category",category);
  if (search) query.set("q",search);
  if (page > 1) query.set("page",String(page));
  return query.size ? `/?${query}` : "/";
}

async function catalogContext({ searchParams }: PageProps) {
  const params = await searchParams;
  const category = typeof params.category === "string" ? params.category : "";
  const search = typeof params.q === "string" ? params.q.trim().slice(0,100) : "";
  const groups = await loadCategories();
  const group = groups.find(group => group.id === category);
  if (category && !group) notFound();
  return { category, search, page: parseProductPage(params.page), groups, group };
}

export async function generateMetadata(props: PageProps) {
  const { category, search, page, group } = await catalogContext(props);
  if (page > 1) await loadItems(page,category,search);
  if (search) return { robots: { index: false }, title: `نتایج جست‌وجوی «${search}»` };
  const alternates = { canonical: publicUrl(catalogUrl(category,search,page)) };
  if (!group) {
    if (page > 1) return { alternates };
    const [seo, name, featured] = await Promise.all([homeSeo(), storeName(), loadFeaturedProduct()]);
    const title = seo.title || defaultStoreTitle(name);
    const description = seo.description || defaultStoreDescription(name);
    return {
      alternates,
      title: { absolute: title },
      description,
      openGraph: {
        type: "website",
        url: alternates.canonical,
        siteName: name,
        title,
        description,
        images: featured ? [{ url: publicUrl(featured.image), alt: featured.title }] : [],
      },
    };
  }
  const { items } = await loadItems(page,category,search);
  return { alternates,
    robots: items.length ? undefined : { index: false }, title: group.name, description: `مشاهدهٔ کالاهای دستهٔ ${group.name} و مقایسهٔ مشخصات و قیمت آن‌ها در ${await storeName()}.` };
}

export default async function Home(props: PageProps) {
  const { category, search, page, groups, group } = await catalogContext(props);
  const path = group ? categoryPath(groups,group.id) : [];
  const children = groups.filter(item => item.parentId === (group?.id ?? null));
  const showIntro = !category && !search && page === 1;
  const [{ items, nextPages }, featured, name] = await Promise.all([
    loadItems(page,category,search),
    showIntro ? loadFeaturedProduct() : undefined,
    showIntro ? storeName() : undefined,
  ]);
  const homeUrl = publicUrl("/");
  const storeId = `${homeUrl}#store`;
  const Heading = showIntro ? "h2" : "h1";
  return <main className="wrap shop-main">
    {showIntro && <script type="application/ld+json" dangerouslySetInnerHTML={{
      __html: JSON.stringify({
        "@context": "https://schema.org",
        "@graph": [
          { "@type": "WebSite", "@id": `${homeUrl}#website`, name, url: homeUrl, publisher: { "@id": storeId } },
          { "@type": "OnlineStore", "@id": storeId, name, url: homeUrl },
        ],
      }).replace(/</g, "\\u003c"),
    }}/>}
    {showIntro && <section className={`hero ${featured ? "" : "hero-no-photo"}`}>
      <div className="hero-copy">
        <span className="hero-label"><span className="hero-label-dot"/><span>فروشگاه آنلاین <bdi>{name}</bdi></span></span>
        <h1>خرید اینترنتی<br/> کالاهای روزمره<span>.</span></h1>
        <p>محصولات فروشگاه را ببین و گزینهٔ دلخواهت را انتخاب کن.</p>
        <Link className="button hero-button" href="/#products">دیدن محصولات <ArrowDownLeft size={18}/></Link>
      </div>
      {featured && <Link className="hero-photo" href={`/products/${featured.id}`}>
        <Image
          src={featured.image}
          alt={featured.title}
          fill
          sizes="(max-width: 650px) calc(100vw - 48px), (max-width: 1264px) calc(48vw - 44px), 563px"
          loading="eager"
          fetchPriority="high"
          unoptimized={!isOptimizableProductImage(featured.image)}
        />
        <span className="hero-photo-link"><ShoppingBag size={17}/> {featured.title} <ArrowLeft size={16}/></span>
      </Link>}
    </section>}
    {showIntro && <section className="benefits" aria-label="امکانات فروشگاه">
      <div><Truck size={23}/><span>محاسبهٔ هزینهٔ ارسال</span></div>
      <div><ShieldCheck size={23}/><span>پرداخت با زرین‌پال</span></div>
      <div><PackageCheck size={23}/><span>ثبت سفارش بدون حساب</span></div>
    </section>}
    <section id="products" className="catalog">
      {path.length > 0 && <nav className="breadcrumbs" aria-label="مسیر دسته‌بندی">
        <Link href={`${catalogUrl("",search)}#products`}>همهٔ کالاها</Link>
        {path.slice(0,-1).map(item => <Link key={item.id} href={`${catalogUrl(item.id,search)}#products`}>{item.name}</Link>)}
        <span aria-current="page">{group?.name}</span>
      </nav>}
      <div className="section-head"><div><Heading>{search ? `نتایج جست‌وجوی «${search}»` : group?.name || "محصولات فروشگاه"}</Heading></div>
        {children.length > 0 && <nav className="filter" aria-label={group ? "زیردسته‌ها" : "دسته‌بندی محصولات"}>
          <Link href={`${catalogUrl(category,search)}#products`} className="selected" aria-current="true">{group ? "همهٔ این دسته" : "همه"}</Link>
          {children.map(child => <Link key={child.id} href={`${catalogUrl(child.id,search)}#products`}>{child.name}</Link>)}
        </nav>}
      </div>
      {items.length ? <ProductCards items={items} groups={groups}/> : <p className="panel empty">
        {search ? "کالایی برای این جست‌وجو پیدا نشد." : "در این بخش هنوز کالایی منتشر نشده است."}
      </p>}
      <ProductPagination page={page} nextPages={nextPages} href={(target) => `${catalogUrl(category,search,target)}#products`}/>
    </section>
    {showIntro && <section className="shop-guide" aria-labelledby="shop-guide-title">
      <h2 id="shop-guide-title">خرید شال، روسری، چادر و عبا از <bdi>{name}</bdi></h2>
      <p>اگر دنبال روسری مشکی مجلسی یا شال و روسری پشمی برای روزهای سرد هستید، از بخش <strong>شال و روسری</strong> شروع کنید. در بخش <strong>چادر و عبا</strong> هم می‌توانید مدل‌ها را ببینید و عکس‌ها و قیمتشان را کنار هم مقایسه کنید.</p>
      <p>برای خرید <strong>کیف</strong>، مدل‌های کیف زنانه و کوله‌پشتی را ببینید. در بخش <strong>لوازم تحریر</strong> هم دفتر، دفترچه، جامدادی و نوشت‌افزار را بر اساس نوع کالا پیدا می‌کنید. قیمت و موجودی هر مدل در صفحهٔ همان محصول درج شده است.</p>
    </section>}
  </main>;
}
