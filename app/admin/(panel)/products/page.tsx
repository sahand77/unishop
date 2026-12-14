import Link from "next/link";
import { notFound } from "next/navigation";
import { Plus, Search } from "lucide-react";
import { AdminProductPrices } from "@/components/admin-product-prices";
import { ProductPagination } from "@/components/product-pagination";
import { categories,parseProductPage,productPage } from "@/lib/catalog";
import { categoryOptions } from "@/lib/category-tree";
import { requireAdmin } from "@/lib/auth";
import { startingPrice } from "@/lib/product-pricing";
import type { Product } from "@/lib/shared";

const productsPath = "/admin/products";
const maxSearchLength = 100;
const sections = [
  { status: "published", label: "کالاهای منتشرشده" },
  { status: "draft", label: "پیش‌نویس‌ها" },
] as const;

function productsHref(status: Product["status"], search: string, page = 1) {
  const query = new URLSearchParams();
  if (status === "draft") query.set("status",status);
  if (search) query.set("q",search);
  if (page > 1) query.set("page",String(page));
  return query.size ? `${productsPath}?${query}` : productsPath;
}

export default async function AdminProducts({ searchParams }: {
  searchParams: Promise<{ status?: string | string[]; q?: string | string[]; page?: string | string[] }>;
}) {
  await requireAdmin();
  const params = await searchParams;
  const status = params.status === "draft" ? "draft" : "published";
  const search = typeof params.q === "string" ? params.q.replaceAll("\0","").trim().slice(0,maxSearchLength) : "";
  const page = parseProductPage(params.page);
  const [{ items: list, nextPages },groups] = await Promise.all([productPage(page,false,"",search,status),categories()]);
  if (page > 1 && !list.length) notFound();
  const labels = new Map(categoryOptions(groups).map(item => [item.id,item.label]));
  const rows = list.map(({ id, title, image, kind, categoryId, offers }) => {
    const { offer, from } = startingPrice(offers.filter(item => item.price > 0));
    return { id, title, image, kind, category: labels.get(categoryId) || "—", from,
      offer: offer && { price: offer.price, salePrice: offer.salePrice } };
  });
  const emptyMessage = search ? "کالایی برای این جست‌وجو در این بخش پیدا نشد."
    : status === "draft" ? "هنوز پیش‌نویسی ذخیره نشده است." : "هنوز کالایی منتشر نشده است.";
  return <div className="flow"><header className="section-head"><h1>کالاها</h1><Link className="button primary" href="/admin/products/new"><Plus size={17}/> افزودن کالا</Link></header>
    <nav className="admin-product-sections" aria-label="بخش‌های کالاها">
      {sections.map(section => <Link key={section.status} href={productsHref(section.status,search)}
        className={status === section.status ? "button primary" : "button"}
        aria-current={status === section.status ? "page" : undefined}>{section.label}</Link>)}
    </nav>
    <form className="admin-product-search" action={productsPath} method="get" role="search" aria-label="جست‌وجوی کالاها">
      {status === "draft" && <input type="hidden" name="status" value={status}/>}
      <input key={search} type="search" name="q" defaultValue={search} maxLength={maxSearchLength}
        aria-label="نام کالا" placeholder="نام کالا را وارد کنید"/>
      <button className="button primary" type="submit"><Search size={17} aria-hidden="true"/> جست‌وجو</button>
      {search && <Link className="button" href={productsHref(status,"")}>پاک کردن جست‌وجو</Link>}
    </form>
    {rows.length ? <AdminProductPrices key={productsHref(status,search,page)} items={rows}/>
      : <div className="panel"><p className="muted">{emptyMessage}</p></div>}
    <ProductPagination page={page} nextPages={nextPages} href={(target) => productsHref(status,search,target)}/>
  </div>;
}
