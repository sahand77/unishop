import type { Metadata } from "next";
import "@fontsource/vazirmatn/400.css";
import "@fontsource/vazirmatn/500.css";
import "@fontsource/vazirmatn/600.css";
import "@fontsource/vazirmatn/700.css";
import "@fontsource/vazirmatn/800.css";
import "./globals.css";
import { CartProvider } from "@/components/cart-context";

const storeIcon = { url: "/apple-icon.png", type: "image/png", sizes: "180x180" };

export const metadata: Metadata = {
  title: "فروشگاه آنلاین",
  referrer: "no-referrer",
  icons: { icon: "/favicon.ico", apple: storeIcon },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="fa" dir="rtl"><body><CartProvider>{children}</CartProvider></body></html>;
}
