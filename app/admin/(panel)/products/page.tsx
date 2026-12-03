import Link from "next/link";
import { notFound } from "next/navigation";
import { Plus, Search } from "lucide-react";
import { ProductPagination } from "@/components/product-pagination";
import { ProductImage } from "@/components/product-image";
import { categories,parseProductPage,productPage } from "@/lib/catalog";
import { categoryOptions } from "@/lib/category-tree";
import { requireAdmin } from "@/lib/auth";

const productsPath = "/admin/products";
const maxSearchLength = 100;

function productsHref(search: string, page: number) {
  const query = new URLSearchParams();
  if (search) query.set("q",search);
  if (page > 1) query.set("page",String(page));
  return query.size ? `${productsPath}?${query}` : productsPath;
}

export default async function AdminProducts({ searchParams }: {
  searchParams: Promise<{ q?: string | string[]; page?: string | string[] }>;
}) {
  await requireAdmin();
  const params = await searchParams;
  const search = typeof params.q === "string" ? params.q.replaceAll("\0","").trim().slice(0,maxSearchLength) : "";
  const page = parseProductPage(params.page);
  const [{ items: list, hasNext },groups] = await Promise.all([productPage(page,false,"",search),categories()]);
  if (page > 1 && !list.length) notFound();
  const labels = new Map(categoryOptions(groups).map(item => [item.id,item.label]));
  return <div className="flow"><header className="section-head"><h1>کالاها</h1><Link className="button primary" href="/admin/products/new"><Plus size={17}/> افزودن کالا</Link></header>
    <form className="admin-product-search" action={productsPath} method="get" role="search" aria-label="جست‌وجوی کالاها">
      <input key={search} type="search" name="q" defaultValue={search} maxLength={maxSearchLength}
        aria-label="نام کالا" placeholder="نام کالا را وارد کنید"/>
      <button className="button primary" type="submit"><Search size={17} aria-hidden="true"/> جست‌وجو</button>
      {search && <Link className="button" href={productsPath}>پاک کردن جست‌وجو</Link>}
    </form>
    <div className="panel table-wrap">{list.length ? <table><thead><tr><th>کالا</th><th>نوع</th><th>دسته</th><th>وضعیت</th><th>عملیات</th></tr></thead>
      <tbody>{list.map((item) => <tr key={item.id}><td><div className="table-product"><ProductImage src={item.image} title={item.title}/><strong>{item.title}</strong></div></td>
        <td>{item.kind === "simple" ? "ساده" : "متغیر"}</td><td>{labels.get(item.categoryId) || "—"}</td>
        <td><span className={`badge ${item.status === "published" ? "paid" : "pending"}`}>{item.status === "published" ? "منتشر شده" : "پیش‌نویس"}</span></td>
        <td><Link href={`/admin/products/${item.id}`}>ویرایش</Link></td></tr>)}</tbody></table>
      : <p className="muted">{search ? "کالایی برای این جست‌وجو پیدا نشد." : "هنوز کالایی ایجاد نشده است."}</p>}</div>
    <ProductPagination page={page} hasNext={hasNext} href={(target) => productsHref(search,target)}/>
  </div>;
}
