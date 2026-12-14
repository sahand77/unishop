import Link from "next/link";
import { notFound } from "next/navigation";
import { ProductForm } from "@/components/admin-forms";
import { categories,product } from "@/lib/catalog";
import { requireAdmin } from "@/lib/auth";
import { storeName } from "@/lib/store-settings";
import { publicUrl } from "@/lib/public-url";

export default async function EditProduct({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const item = id === "new" ? undefined : await product(id);
  if (id !== "new" && !item) notFound();
  const [groups, name] = await Promise.all([categories({ includeSeoSpecs:true }),storeName()]);
  const listHref = item?.status === "draft" ? "/admin/products?status=draft" : "/admin/products";
  return <div className="flow"><nav className="breadcrumbs" aria-label="مسیر صفحه"><Link href={listHref}>کالاها</Link><span>{item ? "ویرایش کالا" : "کالای جدید"}</span></nav>
    <h1>{item?.title || "افزودن کالا"}</h1><ProductForm key={id} initial={item} categories={groups}
      storeName={name} storeUrl={publicUrl("/")}/></div>;
}
