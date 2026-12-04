import { SettingsFormBoundary } from "@/components/settings-navigation";
import { HomeSeoForm, StoreEnamadForm, StoreFooterForm, StoreIdentityForm } from "@/components/admin-forms";
import { requireAdmin } from "@/lib/auth";
import { defaultStoreDescription, defaultStoreTitle, homeSeo, storeEnamad, storeFooter, storeLogo, storeName } from "@/lib/store-settings";

export default async function StoreSettings() {
  await requireAdmin();
  const [name, logo, seo, footer, enamad] = await Promise.all([
    storeName(), storeLogo(), homeSeo(), storeFooter(), storeEnamad(),
  ]);
  return <>
    <h2>فروشگاه</h2>
    <section className="panel flow">
      <h3>هویت فروشگاه</h3>
      <SettingsFormBoundary><StoreIdentityForm name={name} logo={logo}/></SettingsFormBoundary>
    </section>
    <section className="panel flow">
      <h3>سئوی صفحهٔ اصلی</h3>
      <SettingsFormBoundary><HomeSeoForm {...seo} defaultTitle={defaultStoreTitle(name)} defaultDescription={defaultStoreDescription(name)}/></SettingsFormBoundary>
    </section>
    <section className="panel flow">
      <h3>اطلاعات تماس و شبکه‌های اجتماعی</h3>
      <SettingsFormBoundary><StoreFooterForm settings={footer}/></SettingsFormBoundary>
    </section>
    <section className="panel flow">
      <h3>اینماد</h3>
      <SettingsFormBoundary><StoreEnamadForm embed={enamad}/></SettingsFormBoundary>
    </section>
  </>;
}
