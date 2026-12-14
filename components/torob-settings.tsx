import Link from "next/link";
import { ProductPagination } from "@/components/product-pagination";
import { TorobSettingsForm } from "@/components/torob-settings-form";
import { variationName } from "@/lib/catalog";
import { publicUrl } from "@/lib/public-url";
import { pendingTorobOffers, torobSettings } from "@/lib/torob-settings";
import { SettingsFormBoundary } from "./settings-navigation";

const settingsPath = "/admin/settings/connections";
const formatter = new Intl.DateTimeFormat("fa-IR", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Tehran" });

export async function TorobSettings({ page }: { page: number }) {
  const [settings, { items, nextPages }] = await Promise.all([torobSettings(), pendingTorobOffers(page)]);
  return <>
    <section className="panel flow">
      <h3>ترب</h3>
      <p>وضعیت همگام‌سازی <strong>{settings.enabled ? "فعال" : "غیرفعال"}</strong></p>
      <p>نشانی دریافت محصولات برای معرفی به ترب <bdi>{publicUrl("/torob_api/v3/products")}</bdi></p>
      <SettingsFormBoundary><TorobSettingsForm enabled={settings.enabled} hasToken={settings.has_token}/></SettingsFormBoundary>
    </section>
    <section className="panel flow">
      <h3>تغییرات منتظر ارسال به ترب</h3>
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
      <ProductPagination page={page} nextPages={nextPages} label="صفحه‌بندی تغییرات ترب" href={target => target === 1 ? settingsPath : `${settingsPath}?page=${target}`}/>
    </section>
  </>;
}
