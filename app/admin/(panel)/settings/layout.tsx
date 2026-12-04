import { SettingsNavigation } from "@/components/settings-navigation";

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return <div className="flow">
    <h1>تنظیمات</h1>
    <SettingsNavigation>{children}</SettingsNavigation>
  </div>;
}
