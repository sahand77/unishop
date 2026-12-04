import Link from "next/link";
import { AiSettingsForm } from "@/components/ai-settings-form";
import { SmsTemplateForm } from "@/components/sms-template-form";
import { lastSmsTest, smsEvents, smsTemplate } from "@/lib/sms-settings";
import { DigipaySettingsForm, HomeSeoForm, IntegrationForm, StoreEnamadForm, StoreFooterForm, StoreIdentityForm } from "@/components/admin-forms";
import { aiSettings } from "@/lib/ai-settings";
import { requireAdmin } from "@/lib/auth";
import { credentialSource } from "@/lib/integration-settings";
import { digipayStatus } from "@/lib/digipay";
import { defaultStoreDescription, defaultStoreTitle, homeSeo, storeEnamad, storeFooter, storeLogo, storeName } from "@/lib/store-settings";

const smsLabels = {
  login: { title: "پیامک ورود مشتری", valueLabel: "کد ورود" },
  confirm: { title: "پیامک تأیید سفارش", valueLabel: "شمارهٔ سفارش" },
  ship: { title: "پیامک ارسال سفارش", valueLabel: "کد رهگیری مرسوله" },
};

export default async function Settings() {
  await requireAdmin();
  const [name, logo, seo, footer, enamad, zarinpal, digipay, digipayAvailability, sms, templates, lastTest, ai] = await Promise.all([
    storeName(), storeLogo(), homeSeo(), storeFooter(), storeEnamad(),
    credentialSource("zarinpal"), credentialSource("digipay"), digipayStatus(), credentialSource("sms"),
    Promise.all(smsEvents.map(smsTemplate)), lastSmsTest(), aiSettings(),
  ]);
  return <div className="flow">
    <header className="section-head">
      <h1>تنظیمات فروشگاه</h1>
      <Link className="button" href="/admin/settings/torob">تنظیمات ترب</Link>
    </header>
    <details className="panel settings-group" open>
      <summary>هویت فروشگاه</summary>
      <StoreIdentityForm name={name} logo={logo}/>
    </details>
    <details className="panel settings-group">
      <summary>فوتر و اینماد</summary>
      <section className="flow"><h2>اطلاعات تماس و شبکه‌های اجتماعی</h2><StoreFooterForm settings={footer}/></section>
      <section className="flow"><h2>اینماد</h2><StoreEnamadForm embed={enamad}/></section>
    </details>
    <details className="panel settings-group">
      <summary>سئوی صفحهٔ اصلی</summary>
      <HomeSeoForm {...seo} defaultTitle={defaultStoreTitle(name)} defaultDescription={defaultStoreDescription(name)}/>
    </details>
    <details className="panel settings-group">
      <summary>هوش مصنوعی</summary>
      <AiSettingsForm settings={ai}/>
    </details>
    <details className="panel settings-group">
      <summary>پرداخت</summary>
      <section className="flow">
        <h2>درگاه زرین‌پال</h2>
        <p>این شناسه برای پرداخت واقعی استفاده می‌شود.</p>
        <IntegrationForm integration="zarinpal" source={zarinpal}/>
      </section>
      <section className="flow">
        <h2>درگاه اقساطی دیجی‌پی</h2>
        {digipayAvailability === "requires_https" && <p>گزینهٔ دیجی‌پی فعال است. برای پرداخت، نشانی بازگشت فروشگاه باید HTTPS باشد.</p>}
        <DigipaySettingsForm source={digipay} enabled={digipayAvailability !== "disabled"}/>
      </section>
    </details>
    <details className="panel settings-group">
      <summary>پیامک</summary>
      <section className="flow">
        <h2>اتصال به SMS.ir</h2>
        <IntegrationForm integration="sms" source={sms}/>
        <p>{lastTest ? <>آخرین تست {smsLabels[lastTest.event].title} در <time dateTime={lastTest.at}>{new Intl.DateTimeFormat("fa-IR", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Tehran" }).format(new Date(lastTest.at))}</time> — {lastTest.message}</> : "هنوز پیامک تستی ارسال نشده است."}</p>
      </section>
      <section className="flow">
        <h2>قالب‌های پیامک</h2>
        <p>برای تست پیش از ذخیره، قالب را باز کنید و شمارهٔ خودتان را وارد کنید. پیامک با مقدار نمونه ارسال می‌شود.</p>
        {smsEvents.map((event, index) => <SmsTemplateForm key={event} event={event} {...smsLabels[event]} template={templates[index]}/>)}
      </section>
    </details>
  </div>;
}
