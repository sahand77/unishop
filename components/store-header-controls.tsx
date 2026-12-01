"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Search, ShoppingBag } from "lucide-react";
import { fa } from "@/lib/shared";
import { useCart } from "./cart-context";

export function StoreSearch({ storeName }: { storeName: string }) {
  const search = useSearchParams().get("q") ?? "";
  return <form className="store-search" role="search" action="/#products" method="get">
    <button aria-label="جست‌وجو"><Search size={21}/></button>
    <input key={search} defaultValue={search} type="search" name="q" aria-label="جست‌وجوی کالا"
      placeholder={`جست‌وجو در ${storeName}`} maxLength={100}/>
  </form>;
}

export function CartLink() {
  const { items } = useCart();
  const count = items.reduce((sum, item) => sum + item.quantity, 0);
  return <Link href="/cart" className="cart-link" aria-label={`سبد خرید، ${fa(count)} کالا`}>
    <ShoppingBag size={18} aria-hidden="true"/><span>سبد خرید</span>
    <span className="cart-count" aria-hidden="true">{count > 99 ? <bdi dir="ltr">{fa(99)}+</bdi> : fa(count)}</span>
  </Link>;
}
