import type { Metadata } from "next";
import { storeName } from "@/lib/store-settings";

export async function generateMetadata(): Promise<Metadata> {
  return { title: `مدیریت فروشگاه | ${await storeName()}` };
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return children;
}
