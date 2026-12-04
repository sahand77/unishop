import { SettingsFormBoundary } from "@/components/settings-navigation";
import { DigipaySettingsForm, IntegrationForm } from "@/components/admin-forms";
import { requireAdmin } from "@/lib/auth";
import { digipayStatus } from "@/lib/digipay";
import { credentialSource } from "@/lib/integration-settings";

export default async function PaymentSettings() {
  await requireAdmin();
  const [zarinpal, digipay, digipayAvailability] = await Promise.all([
    credentialSource("zarinpal"), credentialSource("digipay"), digipayStatus(),
  ]);
  return <>
    <h2>پرداخت</h2>
    <section className="panel flow">
      <h3>درگاه زرین‌پال</h3>
      <p>این شناسه برای پرداخت واقعی استفاده می‌شود.</p>
      <SettingsFormBoundary><IntegrationForm integration="zarinpal" source={zarinpal}/></SettingsFormBoundary>
    </section>
    <section className="panel flow">
      <h3>درگاه اقساطی دیجی‌پی</h3>
      {digipayAvailability === "requires_https" && <p>گزینهٔ دیجی‌پی فعال است. برای پرداخت، نشانی بازگشت فروشگاه باید HTTPS باشد.</p>}
      <SettingsFormBoundary><DigipaySettingsForm source={digipay} enabled={digipayAvailability !== "disabled"}/></SettingsFormBoundary>
    </section>
  </>;
}
