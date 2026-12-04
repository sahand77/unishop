import { SettingsFormBoundary } from "@/components/settings-navigation";
import { AiSettingsForm } from "@/components/ai-settings-form";
import { TorobSettings } from "@/components/torob-settings";
import { aiSettings } from "@/lib/ai-settings";
import { requireAdmin } from "@/lib/auth";
import { parseProductPage } from "@/lib/catalog";

export default async function ConnectionSettings({ searchParams }: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  await requireAdmin();
  const [settings, params] = await Promise.all([aiSettings(), searchParams]);
  return <>
    <h2>اتصال‌ها</h2>
    <TorobSettings page={parseProductPage(params.page)}/>
    <section className="panel flow">
      <h3>هوش مصنوعی</h3>
      <SettingsFormBoundary><AiSettingsForm settings={settings}/></SettingsFormBoundary>
    </section>
  </>;
}
