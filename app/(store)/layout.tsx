import type { Metadata } from "next";
import { CartProvider } from "@/components/cart-context";
import { StoreHeader,StoreFooter } from "@/components/store-shell";
import { categories } from "@/lib/catalog";
import { defaultStoreDescription, defaultStoreTitle, storeName } from "@/lib/store-settings";
import "../store.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const name = await storeName();
  return {
    title: { default: defaultStoreTitle(name), template: `%s | ${name}` },
    description: defaultStoreDescription(name),
  };
}

export default async function StoreLayout({ children }: { children: React.ReactNode }) {
  return <CartProvider><div className="store-layout"><StoreHeader groups={await categories()}/>{children}<StoreFooter/></div></CartProvider>;
}
