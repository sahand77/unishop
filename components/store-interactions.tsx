"use client";
import { validateRecipient } from "./validate-recipient";
import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { z } from "zod";
import { ArrowLeft, CalendarDays, CreditCard, Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { checkout, getCartAvailability, getQuote } from "@/app/actions";
import { fa, money, provinces, type Quote } from "@/lib/shared";
import type { PaymentProvider } from "@/lib/checkout";
import { useCart } from "./cart-context";
import { PendingButton } from "./pending-button";
import { ProvinceCityFields } from "./province-city-fields";
import { ProductImage } from "./product-image";

export function CartScreen() {
  const { items, ready, setQuantity } = useCart();
  const offerKey = JSON.stringify([...new Set(items.map(({ id }) => id))].sort());
  const [stock,setStock] = useState<{ key: string; available: Map<string,{ available: number; price: number }> | null }>();
  const [retry,setRetry] = useState(0);

  useEffect(() => {
    const ids: string[] = JSON.parse(offerKey);
    if (!ready || !ids.length) return;
    let cancelled = false;
    let pending = false;

    async function refresh() {
      if (pending) return;
      pending = true;
      try {
        const batches = [];
        for (let index = 0; index < ids.length; index += 50) {
          batches.push(getCartAvailability(ids.slice(index,index+50)));
        }
        const offers = (await Promise.all(batches)).flat();
        if (!cancelled) setStock({ key:offerKey,available:new Map(offers.map(offer => [offer.id,offer])) });
      } catch {
        if (!cancelled) setStock({ key:offerKey,available:null });
      } finally {
        pending = false;
      }
    }

    function refreshIfVisible() {
      if (document.visibilityState === "visible") void refresh();
    }

    void refresh();
    window.addEventListener("focus",refreshIfVisible);
    document.addEventListener("visibilitychange",refreshIfVisible);
    const timer = window.setInterval(refreshIfVisible,30_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener("focus",refreshIfVisible);
      document.removeEventListener("visibilitychange",refreshIfVisible);
    };
  },[offerKey,ready,retry]);

  const available = stock?.key === offerKey ? stock.available : undefined;
  const pricedItems = items.map(item => {
    const price = available?.get(item.id)?.price ?? item.price;
    return price === item.price ? item : { ...item, price };
  });
  const lines = pricedItems.map((item) => {
    const limit = Math.min(available?.get(item.id)?.available ?? 0,99);
    return { item,limit,stockIssue:!!available && item.quantity > limit };
  });
  const hasStockIssue = lines.some(({ stockIssue }) => stockIssue);
  const subtotal = pricedItems.reduce((sum,item) => sum + item.quantity*item.price,0);
  if (!ready) return <p>در حال بارگذاری سبد خرید…</p>;
  if (!items.length) return <EmptyBasket/>;
  return <div className="split">
    <div className="panel basket">{lines.map(({ item,limit,stockIssue }) => (
      <article key={item.id} className="basket-item" data-stock-issue={stockIssue}>
      <ProductImage className="basket-image" src={item.image} title={item.title}/>
      <div><Link href={`/products/${item.productId}`}><strong>{item.title}</strong></Link>
        {item.variant && <p>{item.variant}</p>}<span>{money(item.price)}</span>
        {stockIssue && <p className="basket-stock-error" role="alert">
          {limit <= 0 ? "این گزینه دیگر موجود نیست. آن را از سبد حذف کنید."
            : `تعداد در سبد ${fa(item.quantity)} است. حداکثر ${fa(limit)} عدد قابل سفارش است.`}
        </p>}
        {available && !stockIssue && item.quantity === limit && <p>حداکثر تعداد قابل سفارش در سبد است.</p>}
      </div>
      <div className="basket-actions"><div className="stepper">
        <button type="button" aria-label="افزایش تعداد" disabled={!available || item.quantity >= limit}
          onClick={() => setQuantity(item.id,item.quantity+1)}><Plus size={16}/></button>
        <span>{fa(item.quantity)}</span>
        <button type="button" aria-label="کاهش تعداد" onClick={() => setQuantity(item.id,item.quantity-1)}><Minus size={16}/></button>
      </div><button className="icon-link" type="button" aria-label="حذف کالا" onClick={() => setQuantity(item.id,0)}><Trash2 size={17}/></button></div>
      </article>
    ))}</div>
    <aside className="panel flow summary"><h2>خلاصهٔ سبد</h2>
      <p><span>جمع کالاها</span><strong>{money(subtotal)}</strong></p>
      {available === undefined && <div role="status">در حال بررسی موجودی کالاها…</div>}
      {available === null && <div className="notice error" role="status">موجودی کالاها بررسی نشد. <button type="button" className="button"
        onClick={() => { setStock(undefined); setRetry((count) => count+1); }}>تلاش دوباره</button></div>}
      {hasStockIssue && <div className="notice error">تعداد کالاهای مشخص‌شده را اصلاح کنید تا بتوانید سفارش را ادامه دهید.</div>}
      {available && !hasStockIssue ? <Link className="button primary" href="/checkout">ادامه و ثبت سفارش <ArrowLeft size={17}/></Link>
        : <button className="button primary" type="button" disabled>ادامه و ثبت سفارش <ArrowLeft size={17}/></button>}
    </aside>
  </div>;
}

function EmptyBasket() {
  return <div className="panel empty flow"><ShoppingBag size={34}/><h2>سبد خرید خالی است</h2>
    <Link href="/#products" className="button primary">دیدن محصولات</Link></div>;
}

const emptyCustomer = { name:"",mobile:"",province:"",city:"",address:"",postalCode:"" };
const checkoutDraftSchema = z.object({
  customer: z.object({ name:z.string(),mobile:z.string(),province:z.string().refine(value => !value || provinces.some(province => province === value)),
    city:z.string(),address:z.string(),postalCode:z.string() }),
  selected: z.string(), revision: z.string(),
});
type CheckoutDraft = z.infer<typeof checkoutDraftSchema>;
const emptyDraft: CheckoutDraft = { customer:emptyCustomer,selected:"",revision:"" };
const checkoutDraftKey = (customerId: string | null) => `unishop-checkout-draft:${customerId ?? "guest"}`;

function readCheckoutDraft(key: string) {
  try {
    const result = checkoutDraftSchema.safeParse(JSON.parse(localStorage.getItem(key) ?? "null"));
    return result.success ? result.data : undefined;
  } catch { /* An unreadable draft should not block checkout. */ }
}

function writeCheckoutDraft(key: string, customer: CheckoutDraft["customer"], selected = "") {
  const draft = { customer,selected,revision:crypto.getRandomValues(new Uint32Array(4)).join("-") };
  try { localStorage.setItem(key,JSON.stringify(draft)); } catch { /* Checkout still works without storage. */ }
  return draft;
}

const digits = (value: string) => value.replace(/[۰-۹]/g,(char) => String(char.charCodeAt(0)-1776))
  .replace(/[٠-٩]/g,(char) => String(char.charCodeAt(0)-1632));

const paymentOptions = [
  { id: "zarinpal", name: "زرین‌پال", description: "پرداخت یکجا", Icon: CreditCard },
  { id: "zibal", name: "زیبال", description: "پرداخت یکجا", Icon: CreditCard },
  { id: "digipay", name: "دیجی‌پی", description: "خرید اقساطی", Icon: CalendarDays },
  { id: "torobpay", name: "ترب‌پی", description: "خرید اقساطی", Icon: CalendarDays },
] as const;

export function CheckoutScreen({ saved, customerId, zarinpalEnabled, digipay, torobpay, zibal }: {
  saved: import("@/lib/profile").SavedAddress[]; customerId: string | null; zarinpalEnabled: boolean;
  digipay: Awaited<ReturnType<typeof import("@/lib/digipay").digipayStatus>>;
  torobpay: Awaited<ReturnType<typeof import("@/lib/torobpay").torobpayStatus>>;
  zibal: Awaited<ReturnType<typeof import("@/lib/zibal").zibalStatus>>;
}) {
  const { items, ready } = useCart();
  const draftKey = checkoutDraftKey(customerId);
  const [draft,setDraft] = useState<CheckoutDraft>();
  const [discountCode,setDiscountCode] = useState("");
  const [appliedCode,setAppliedCode] = useState("");
  const [priced,setPriced] = useState<{ key: string; quote?: Quote; error?: string }>();
  const [shippingEstimate,setShippingEstimate] = useState<{ key: string; fee: number }>();
  const [quoteRetry,setQuoteRetry] = useState(0);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [pending,start] = useTransition();
  const [redirecting,setRedirecting] = useState(false);
  const busy = pending || redirecting;
  const [attempt,setAttempt] = useState("");
  const [provider, setProvider] = useState<PaymentProvider>("zarinpal");
  const availability = { zarinpal: zarinpalEnabled ? "ready" : "disabled", digipay, torobpay, zibal };
  const selectedProvider = availability[provider] === "ready" ? provider : paymentOptions.find(({ id }) => availability[id] === "ready")?.id;
  const visiblePaymentOptions = paymentOptions.filter(({ id }) => availability[id] !== "disabled");
  const insecurePaymentOptions = visiblePaymentOptions.filter(({ id }) => availability[id] === "requires_https");
  const lines = items.map(({ id,quantity }) => ({ id,quantity }));
  const pendingCode = discountCode.trim();
  const hasUnappliedCode = !!pendingCode && pendingCode !== appliedCode;
  const destinationKey = ready && lines.length && draft?.customer.province && draft.customer.city
    ? JSON.stringify([lines,draft.customer.province,draft.customer.city]) : "";
  const pricingKey = destinationKey ? JSON.stringify([destinationKey,appliedCode,quoteRetry]) : "";
  const currentPricing = priced?.key === pricingKey ? priced : undefined;
  const pricing = currentPricing?.quote;
  const paymentUnavailable = !!pricing && pricing.total > 0 && !selectedProvider;
  const calculating = !!pricingKey && !currentPricing;
  const shipping = pricing?.shipping ?? (shippingEstimate?.key === destinationKey ? shippingEstimate.fee : undefined);
  const estimate = items.reduce((total,item) => total+item.quantity*item.price,0);

  useEffect(() => {
    setDraft(readCheckoutDraft(draftKey) ?? emptyDraft);
    function reset(event: PageTransitionEvent) {
      if (event.persisted) setRedirecting(false);
    }
    window.addEventListener("pageshow",reset);
    return () => window.removeEventListener("pageshow",reset);
  },[draftKey]);

  useEffect(() => {
    if (!pricingKey) return;
    const [quoteLines,province,city] = JSON.parse(destinationKey);
    let cancelled = false;
    getQuote(quoteLines,province,city,appliedCode).then(async result => {
      if (cancelled) return;
      setPriced({ key:pricingKey,...result });
      const shippingQuote = result.quote ?? (appliedCode
        ? (await getQuote(quoteLines,province,city).catch(() => undefined))?.quote : undefined);
      if (!cancelled && shippingQuote) setShippingEstimate({ key:destinationKey,fee:shippingQuote.shipping });
    }).catch(() => {
      if (!cancelled) setPriced({ key:pricingKey,error:"ارتباط با فروشگاه برقرار نشد." });
    });
    return () => { cancelled = true; };
  },[pricingKey,destinationKey,appliedCode]);

  if (!ready) return <p>در حال بارگذاری سبد خرید…</p>;
  if (!items.length) return <EmptyBasket/>;
  if (!draft) return <p>در حال بارگذاری فرم سفارش…</p>;
  const { customer } = draft;
  const selected = saved.some((entry) => entry.id === draft.selected) ? draft.selected : "";

  function saveDraft(customer: CheckoutDraft["customer"], selected = "") {
    setDraft(writeCheckoutDraft(draftKey,customer,selected));
  }

  function field(name: keyof typeof customer, value: string) {
    saveDraft({ ...customer,[name]:value });
  }
  function changeLocation(location: Pick<typeof customer,"province" | "city">) {
    saveDraft({ ...customer,...location });
    resetDestinationPricing();
  }
  function resetDestinationPricing() {
    setPriced(undefined);
    setShippingEstimate(undefined);
    setQuoteRetry(count => count+1);
    resetOrderFeedback();
  }
  function resetOrderFeedback() {
    setNotice(""); setError(""); setAttempt("");
  }
  function changeDiscount(code: string) {
    setDiscountCode(code);
    setAppliedCode("");
    resetOrderFeedback();
  }
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !pricing || paymentUnavailable || hasUnappliedCode || !validateRecipient(event)) return;
    setError(""); setNotice("");
    const key = attempt || crypto.randomUUID();
    const draftRevision = draft?.revision;
    setAttempt(key);
    start(async () => {
      try {
        const result = await checkout({ lines,customer,attempt:key,shown:pricing,discountCode:appliedCode,provider:selectedProvider });
        if ("error" in result) { setError(result.error); return; }
        if ("changed" in result) {
          setPriced({ key: pricingKey, quote: result.changed });
          setShippingEstimate({ key:destinationKey,fee:result.changed.shipping });
          setNotice("مبلغ تغییر کرده است. جمع جدید را بررسی کنید و سفارش را دوباره تأیید کنید.");
          return;
        }
        try { localStorage.setItem(`unishop-paid-${result.orderId}`,JSON.stringify({ lines,draftRevision })); } catch { /* Checkout can continue without cart storage. */ }
        window.location.assign(result.url);
        setRedirecting(true);
      } catch { setError("ارتباط با فروشگاه برقرار نشد. دوباره تلاش کنید."); }
    });
  }
  return <form noValidate onSubmit={submit} className="split">
    <fieldset className="panel flow checkout-fields" disabled={busy}>
      <h2>اطلاعات گیرنده</h2>
      {saved.length > 0 && <label>آدرس ذخیره‌شده<select value={selected} onChange={event => {
        const id = event.target.value;
        saveDraft(saved.find(a => a.id === id)?.recipient ?? emptyCustomer,id);
        resetDestinationPricing();
      }}><option value="">ورود دستی</option>{saved.map(a => <option key={a.id} value={a.id}>{a.recipient.name} · {a.recipient.city}، {a.recipient.address}</option>)}</select></label>}
      <div className="form-grid">
        <label><span>نام و نام خانوادگی <span aria-hidden="true">*</span></span><input required name="name" autoComplete="name" minLength={2} value={customer.name} onChange={(event) => field("name",event.target.value)}/></label>
        <label><span>شمارهٔ موبایل <span aria-hidden="true">*</span></span><input required name="mobile" inputMode="numeric" autoComplete="tel" dir="ltr" value={customer.mobile} onChange={(event) => field("mobile",digits(event.target.value))}/></label>
        <ProvinceCityFields province={customer.province} city={customer.city} onChange={changeLocation}/>
        <label><span>کد پستی <span aria-hidden="true">*</span></span><input required name="postalCode" dir="ltr" inputMode="numeric" autoComplete="postal-code" value={customer.postalCode} onChange={(event) => field("postalCode",digits(event.target.value))}/></label>
      </div>
      <label><span>نشانی کامل <span aria-hidden="true">*</span></span><textarea required name="address" autoComplete="street-address" minLength={8} value={customer.address} onChange={(event) => field("address",event.target.value)}/></label>
    </fieldset>
    <aside className="panel flow summary"><h2>صورتحساب</h2>
      <label>کد تخفیف (اختیاری)<input dir="ltr" maxLength={32} autoComplete="off" spellCheck={false}
        value={discountCode} disabled={busy} onChange={event => changeDiscount(event.target.value)}/></label>
      {hasUnappliedCode &&
        <button type="button" className="button" disabled={busy || !destinationKey} onClick={() => {
          setAppliedCode(pendingCode);
          resetOrderFeedback();
        }}>اعمال کد تخفیف</button>}
      {discountCode && <button type="button" className="button" disabled={busy} onClick={() => changeDiscount("")}>حذف کد تخفیف</button>}
      <p><span>جمع کالاها</span><strong>{money(pricing?.subtotal ?? estimate)}</strong></p>
      <p aria-live="polite"><span>هزینهٔ ارسال</span><strong>{shipping !== undefined ? money(shipping)
        : calculating ? "در حال محاسبه…" : destinationKey ? "محاسبه نشد" : "پس از انتخاب استان و شهر"}</strong></p>
      {pricing?.discount && <p><span>تخفیف <bdi>{pricing.discount.code}</bdi></span><strong>{money(pricing.discount.amount)}</strong></p>}
      {calculating && appliedCode && <div role="status">در حال بررسی کد تخفیف…</div>}
      {pricing && <p className="total"><span>مبلغ پرداخت</span><strong>{money(pricing.total)}</strong></p>}
      {visiblePaymentOptions.length > (zarinpalEnabled ? 1 : 0) && pricing?.total !== 0 && <fieldset className="checkout-payment" disabled={busy}
        aria-describedby={insecurePaymentOptions.length ? "checkout-payment-availability" : undefined}>
        <legend>روش پرداخت</legend>
        <div className="checkout-payment-options">
          {visiblePaymentOptions.map(({ id, name, description, Icon }) => {
            const unavailable = availability[id] !== "ready";
            return <label key={id} className="checkout-payment-option">
              <Icon aria-hidden="true" className="checkout-payment-icon" size={20}/>
              <input type="radio" name="payment-provider" value={id} checked={selectedProvider === id} disabled={unavailable}
                onChange={() => { setProvider(id); resetOrderFeedback(); }}/>
              <span className="checkout-payment-text"><strong>{name}</strong><small>{description}</small></span>
            </label>;
          })}
        </div>
        {insecurePaymentOptions.length > 0 && <div className="checkout-payment-note" id="checkout-payment-availability">
          برای پرداخت با {insecurePaymentOptions.map(({ name }) => name).join(" و ")} از نسخهٔ امن فروشگاه استفاده کنید.
        </div>}
      </fieldset>}
      {paymentUnavailable && <p className="notice error" role="alert">در حال حاضر روش پرداخت فعالی در دسترس نیست.</p>}
      {currentPricing?.error && <div className="notice error" role="alert">{currentPricing.error} <button type="button"
        className="button" onClick={() => setQuoteRetry(count => count+1)}>تلاش دوباره</button></div>}
      {error && <div className="notice error" role="alert">{error}</div>}
      {notice && <div className="notice" role="status">{notice}</div>}
      {pricing && <PendingButton className="button primary" busy={busy} disabled={hasUnappliedCode || paymentUnavailable} type="submit"
            pendingLabel={pricing.total === 0 ? "در حال ثبت سفارش…" : "در حال اتصال به درگاه…"}>
          {pricing.total === 0 ? "ثبت سفارش" : "تأیید و پرداخت"} <ArrowLeft size={17}/>
        </PendingButton>}
    </aside>
  </form>;
}

export function ClearPaidCart({ orderId, customerId }: { orderId: string; customerId: string | null }) {
  const { ready,consume } = useCart();
  useEffect(() => {
    if (!ready) return;
    const key = `unishop-paid-${orderId}`;
    try {
      const saved = localStorage.getItem(key);
      if (!saved) return;
      localStorage.removeItem(key);
      const receipt = JSON.parse(saved);
      consume(Array.isArray(receipt) ? receipt : receipt.lines);
      const draftKey = checkoutDraftKey(customerId);
      if (receipt.draftRevision && readCheckoutDraft(draftKey)?.revision === receipt.draftRevision) {
        localStorage.removeItem(draftKey);
      }
    } catch { /* The saved cart or draft may no longer exist. */ }
  },[ready,orderId,customerId,consume]);
  return null;
}
