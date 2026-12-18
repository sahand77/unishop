import { SettingsFormBoundary } from "@/components/settings-navigation";
import { InstallmentSettingsForm, IntegrationForm, ZibalSettingsForm } from "@/components/admin-forms";
import { requireAdmin } from "@/lib/auth";
import { digipayStatus } from "@/lib/digipay";
import { credentialSource, isZarinpalEnabled } from "@/lib/integration-settings";
import { torobpayStatus } from "@/lib/torobpay";
import { zibalStatus } from "@/lib/zibal";

export default async function PaymentSettings() {
  await requireAdmin();
  const [zarinpal, zarinpalEnabled, digipay, digipayAvailability, torobpay, torobpayAvailability, zibal, zibalAvailability] = await Promise.all([
    credentialSource("zarinpal"), isZarinpalEnabled(), credentialSource("digipay"), digipayStatus(),
    credentialSource("torobpay"), torobpayStatus(),
    credentialSource("zibal"), zibalStatus(),
  ]);
  return <>
    <h2>پرداخت</h2>
    <section className="panel flow">
      <h3>درگاه زرین‌پال</h3>
      <p>این شناسه برای پرداخت واقعی استفاده می‌شود.</p>
      <SettingsFormBoundary><IntegrationForm integration="zarinpal" source={zarinpal} enabled={zarinpalEnabled}/></SettingsFormBoundary>
    </section>
    <section className="panel flow">
      <h3>درگاه زیبال</h3>
      {zibalAvailability === "requires_https" && <p>گزینهٔ زیبال فعال است. برای پرداخت، نشانی بازگشت فروشگاه باید HTTPS باشد.</p>}
      <SettingsFormBoundary><ZibalSettingsForm source={zibal} enabled={zibalAvailability !== "disabled"}/></SettingsFormBoundary>
    </section>
    <section className="panel flow">
      <h3>درگاه اقساطی دیجی‌پی</h3>
      {digipayAvailability === "requires_https" && <p>گزینهٔ دیجی‌پی فعال است. برای پرداخت، نشانی بازگشت فروشگاه باید HTTPS باشد.</p>}
      <SettingsFormBoundary><InstallmentSettingsForm provider="digipay" source={digipay} enabled={digipayAvailability !== "disabled"}/></SettingsFormBoundary>
    </section>
    <section className="panel flow">
      <h3>درگاه اقساطی ترب‌پی</h3>
      {torobpayAvailability === "requires_https" && <p>گزینهٔ ترب‌پی فعال است. برای پرداخت، نشانی بازگشت فروشگاه باید HTTPS باشد.</p>}
      <SettingsFormBoundary><InstallmentSettingsForm provider="torobpay" source={torobpay} enabled={torobpayAvailability !== "disabled"}/></SettingsFormBoundary>
    </section>
  </>;
}
