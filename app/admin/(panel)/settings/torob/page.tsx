import Link from "next/link";
import { ProductPagination } from "@/components/product-pagination";
import { TorobSettingsForm } from "@/components/torob-settings-form";
import { requireAdmin } from "@/lib/auth";
import { parseProductPage, variationName } from "@/lib/catalog";
import { publicUrl } from "@/lib/public-url";
import { pendingTorobOffers, torobSettings } from "@/lib/torob-settings";

const settingsPath = "/admin/settings/torob";
const formatter = new Intl.DateTimeFormat("fa-IR", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Tehran" });

export default async function TorobSettings({ searchParams }: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  await requireAdmin();
  const page = parseProductPage((await searchParams).page);
  const [settings, { items, hasNext }] = await Promise.all([torobSettings(), pendingTorobOffers(page)]);
  return <div className="flow">
    <header className="section-head">
      <h1>تنظیمات ترب</h1>
      <Link className="button" href="/admin/settings">بازگشت به تنظیمات فروشگاه</Link>
    </header>
    <section className="panel flow">
      <h2>اتصال به ترب</h2>
      <p>وضعیت همگام‌سازی <strong>{settings.enabled ? "فعال" : "غیرفعال"}</strong></p>
      <p>نشانی دریافت محصولات برای معرفی به ترب <bdi>{publicUrl("/torob_api/v3/products")}</bdi></p>
      <TorobSettingsForm enabled={settings.enabled} hasToken={settings.has_token}/>
    </section>
    <section className="panel flow">
      <h2>تغییرات منتظر ارسال</h2>
      {!settings.enabled && <p className="muted">همگام‌سازی غیرفعال است. ثبت تغییرات جدید و ارسال موارد صف پس از فعال‌سازی شروع می‌شود.</p>}
      {items.length ? <div className="table-wrap"><table>
        <thead><tr><th scope="col">کالا</th><th scope="col">تنوع و کد کالا</th><th scope="col">تغییر برای ترب</th><th scope="col">زمان ثبت</th></tr></thead>
        <tbody>{items.map(item => <tr key={item.offer_id}>
          <td><Link href={`/admin/products/${encodeURIComponent(item.product_id)}`}>{item.title}</Link></td>
          <td>{variationName(item.attributes, item.options) || "بدون تنوع"}{item.sku && <> · <bdi>{item.sku}</bdi></>}</td>
          <td>{item.visible ? "به‌روزرسانی" : "خروج از فهرست"}</td>
          <td><time dateTime={item.changed.toISOString()}>{formatter.format(item.changed)}</time></td>
        </tr>)}</tbody>
      </table></div> : <p className="muted">{page > 1 ? "در این صفحه تغییری در انتظار ارسال نیست." : "تغییری در انتظار ارسال نیست."}</p>}
      <ProductPagination page={page} hasNext={hasNext} label="صفحه‌بندی تغییرات ترب" href={target => target === 1 ? settingsPath : `${settingsPath}?page=${target}`}/>
    </section>
  </div>;
}
