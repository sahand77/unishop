"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { CartLine } from "@/lib/shared";

export type BasketItem = { id: string; productId: string; title: string; variant: string; price: number; image: string; quantity: number };
const basketKey = "unishop-basket";
type SavedCart = { id: string; revision: number; items: BasketItem[] };
type Basket = {
  items: BasketItem[]; ready: boolean;
  add: (item: BasketItem, available: number) => void;
  setQuantity: (id: string, quantity: number) => void;
  consume: (snapshot: CartLine[]) => void;
};
const Context = createContext<(Basket & { snapshot: SavedCart | null }) | null>(null);

function newCart(items: BasketItem[]): SavedCart {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const id = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
  return { id, revision: Date.now(), items };
}

function readCart(): SavedCart | BasketItem[] | null {
  try {
    const stored = JSON.parse(localStorage.getItem(basketKey) || "null");
    const items: unknown = Array.isArray(stored) ? stored : stored?.items;
    if (!Array.isArray(items)) return null;
    const validItems = items.filter(item => item && typeof item.id === "string"
      && /^[a-z0-9-]{1,80}$/i.test(item.id) && Number.isInteger(item.quantity) && item.quantity > 0);
    if (typeof stored.id === "string" && /^[0-9a-f]{32}$/.test(stored.id)
      && Number.isSafeInteger(stored.revision) && stored.revision > 0) {
      return { id: stored.id, revision: stored.revision, items: validItems };
    }
    return validItems;
  } catch { return null; }
}

function writeCart(cart: SavedCart) {
  try { localStorage.setItem(basketKey, JSON.stringify(cart)); }
  catch { /* The cart is still usable in memory when storage is unavailable. */ }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [snapshot, setSnapshot] = useState<SavedCart | null>(null);
  const current = useRef<SavedCart | null>(null);
  const [ready,setReady] = useState(false);
  useEffect(() => {
    const stored = readCart();
    if (Array.isArray(stored)) {
      current.current = stored.length ? newCart(stored) : null;
      if (current.current) writeCart(current.current);
    } else {
      current.current = stored;
    }
    setSnapshot(current.current);
    setReady(true);

    function syncTabs(event: StorageEvent) {
      if (event.key !== basketKey && event.key !== null) return;
      const latest = readCart();
      current.current = Array.isArray(latest) ? null : latest;
      setSnapshot(current.current);
    }
    window.addEventListener("storage", syncTabs);
    return () => window.removeEventListener("storage", syncTabs);
  }, []);

  const update = useCallback((change: (items: BasketItem[]) => BasketItem[]) => {
    const stored = readCart();
    const before = stored && !Array.isArray(stored) && (!current.current || stored.revision >= current.current.revision)
      ? stored : current.current;
    const items = change(before?.items ?? []);
    if (!before && !items.length) return;
    const next = before ? { ...before, revision: Math.max(Date.now(), before.revision + 1), items } : newCart(items);
    current.current = next;
    writeCart(next);
    setSnapshot(next);
  }, []);

  function add(item: BasketItem, available: number) {
    update((before) => {
      const previous = before.find((line) => line.id === item.id);
      const next = { ...item, quantity: Math.min(available,99,(previous?.quantity || 0)+item.quantity) };
      return previous ? before.map((line) => line.id === item.id ? next : line) : [...before,next];
    });
  }
  function setQuantity(id: string, quantity: number) {
    update((before) => quantity <= 0 ? before.filter((item) => item.id !== id)
      : before.map((item) => item.id === id ? { ...item, quantity: Math.min(quantity,99) } : item));
  }
  const consume = useCallback((receipt: CartLine[]) => {
    update((before) => before.map((item) => {
      const ordered = receipt.find((line) => line.id === item.id);
      return ordered ? { ...item, quantity: item.quantity - ordered.quantity } : item;
    }).filter((item) => item.quantity > 0));
  }, [update]);
  return <Context.Provider value={{ items: snapshot?.items ?? [], ready, add, setQuantity, consume, snapshot }}>{children}</Context.Provider>;
}

export function CartSync({ customerId }: { customerId: string | null }) {
  const { snapshot } = useCart();
  useEffect(() => {
    if (!snapshot) return;
    const body = JSON.stringify({ id: snapshot.id, revision: snapshot.revision, customerId,
      items: snapshot.items.map(({ id, quantity }) => ({ id, quantity: Math.min(quantity, 99) })) });
    let cancelled = false;
    let retry: number;

    async function sync(keepalive: boolean) {
      try {
        const response = await fetch("/api/cart", {
          method: "POST", headers: { "content-type": "application/json" }, body, keepalive,
        });
        if (response.status < 500) return;
      } catch { /* Retry while this snapshot is still current. */ }
      if (!cancelled) retry = window.setTimeout(() => void sync(false), 5_000);
    }

    void sync(true);
    return () => { cancelled = true; window.clearTimeout(retry); };
  }, [snapshot, customerId]);
  return null;
}

export function useCart() {
  const basket = useContext(Context);
  if (!basket) throw new Error("CartProvider is required");
  return basket;
}
