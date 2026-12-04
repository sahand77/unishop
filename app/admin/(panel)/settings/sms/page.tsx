import { SettingsFormBoundary } from "@/components/settings-navigation";
import { IntegrationForm } from "@/components/admin-forms";
import { SmsTemplateForm } from "@/components/sms-template-form";
import { requireAdmin } from "@/lib/auth";
import { credentialSource } from "@/lib/integration-settings";
import { lastSmsTest, smsEvents, smsTemplate } from "@/lib/sms-settings";

const smsLabels = {
  login: { title: "پیامک ورود مشتری", valueLabel: "کد ورود" },
  confirm: { title: "پیامک تأیید سفارش", valueLabel: "شمارهٔ سفارش" },
  ship: { title: "پیامک ارسال سفارش", valueLabel: "کد رهگیری مرسوله" },
};

const formatter = new Intl.DateTimeFormat("fa-IR", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Tehran" });

export default async function SmsSettings() {
  await requireAdmin();
  const [source, templates, lastTest] = await Promise.all([
    credentialSource("sms"), Promise.all(smsEvents.map(smsTemplate)), lastSmsTest(),
  ]);
  return <>
    <h2>پیامک</h2>
    <section className="panel flow">
      <h3>اتصال به <bdi>SMS.ir</bdi></h3>
      <SettingsFormBoundary><IntegrationForm integration="sms" source={source}/></SettingsFormBoundary>
    </section>
    <section className="panel flow">
      <h3>قالب‌های پیامک</h3>
      <p>برای تست پیش از ذخیره، قالب را باز کنید و شمارهٔ خودتان را وارد کنید. پیامک با مقدار نمونه ارسال می‌شود.</p>
      {smsEvents.map((event, index) => <SmsTemplateForm key={event} event={event} {...smsLabels[event]} template={templates[index]}
        lastTest={lastTest?.event === event ? {
          at: lastTest.at, date: formatter.format(new Date(lastTest.at)), message: lastTest.message,
        } : undefined}/>)}
    </section>
  </>;
}
