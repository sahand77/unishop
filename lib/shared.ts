export const provinces = [
  "آذربایجان شرقی", "آذربایجان غربی", "اردبیل", "اصفهان", "البرز", "ایلام",
  "بوشهر", "تهران", "چهارمحال و بختیاری", "خراسان جنوبی", "خراسان رضوی",
  "خراسان شمالی", "خوزستان", "زنجان", "سمنان", "سیستان و بلوچستان", "فارس",
  "قزوین", "قم", "کردستان", "کرمان", "کرمانشاه", "کهگیلویه و بویراحمد",
  "گلستان", "گیلان", "لرستان", "مازندران", "مرکزی", "هرمزگان", "همدان", "یزد",
] as const;

export const fa = (value: number) => new Intl.NumberFormat("fa-IR").format(value);
const tomanFormat = new Intl.NumberFormat("fa-IR", { useGrouping: true, maximumFractionDigits: 0 });
export const toman = (value: number) => tomanFormat.format(value);
export const money = (value: number) => `${toman(value)} تومان`;
export const selectionKey = (options: Record<string, string>) =>
  JSON.stringify(Object.entries(options).sort(([a], [b]) => a.localeCompare(b, "en")));
export const paymentLabels = {
  pending: "در انتظار پرداخت", review: "در انتظار بررسی", paid: "پرداخت شده",
  canceled: "لغو شده", failed: "ناموفق",
};
export const customerPaymentLabels = { ...paymentLabels, review: "پرداخت هنوز تأیید نشده" };
export const fulfillmentLabels = {
  awaiting_confirmation: "در انتظار تأیید",
  awaiting_shipment: "در انتظار ارسال",
  shipped: "ارسال شده",
  canceled: "لغو شده",
};
export type FulfillmentStatus = keyof typeof fulfillmentLabels;
export type Attribute = { id: string; name: string; values: { id: string; name: string }[] };
export type Category = { id: string; name: string; parentId: string | null; seoSpecs?: string };
export type Offer = {
  id: string; options: Record<string, string>; price: number; salePrice: number | null; stock: number;
  weight: number; sku: string; image: string; active: boolean;
};
import type { ProductMedia } from "./product-media";

export const purchaseTypes = {
  installment: "قسطی",
  cheaper: "ارزان‌تر",
};
export type PurchaseType = keyof typeof purchaseTypes;

export type Product = {
  id: string; title: string; description: string; categoryId: string;
  seoTitle?: string; seoDescription?: string;
  kind: "simple" | "variable"; status: "draft" | "published";
  image: string; imageAlt?: string; gallery: ProductMedia[]; attributes: Attribute[]; offers: Offer[];
  basalamUrl: string; alternativePurchase: { url: string; type: PurchaseType } | null;
};
export type CartLine = { id: string; quantity: number };
export type Quote = {
  subtotal: number; quantity: number; weight: number; shipping: number; total: number;
  discount?: { code: string; amount: number };
  items: { id: string; title: string; variant: string; quantity: number; price: number; image: string }[];
};
export type ShippingRule = {
  id: string; name: string; priority: number; fee: number; provinces: string[]; categories: string[];
  cities?: { province: string; city: string }[];
  minQuantity: number | null; maxQuantity: number | null; minWeight: number | null;
  maxWeight: number | null; minSubtotal: number | null; maxSubtotal: number | null;
};
