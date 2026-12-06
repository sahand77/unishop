"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, Check, ChevronLeft, ChevronRight, CreditCard, Expand, Minus, PackageCheck, Play, Plus, Share2, ShoppingBag, Store, Tag, Truck, X } from "lucide-react";
import { effectivePrice, startingPrice } from "@/lib/product-pricing";
import { fa, selectionKey, type Product } from "@/lib/shared";
import { isOptimizableProductImage, offerMedia, productImageAlt, type ProductMedia } from "@/lib/product-media";
import { productUrl } from "@/lib/product-url";
import { useCart } from "./cart-context";
import { ProductImage } from "./product-image";
import { ProductPrice } from "./product-price";

export function ProductDetail({ product, category, storeName, initialOffer }: { initialOffer?: string; product: Product; category?: string; storeName: string }) {
  const { add, items, ready } = useCart();
  const [selected,setSelected] = useState<Record<string,string>>(() => product.offers.find(offer => offer.id === initialOffer)?.options ?? {});
  const [requestedQuantity,setRequestedQuantity] = useState(1);
  const [photo,setPhoto] = useState("");
  const [showCartFeedback,setShowCartFeedback] = useState(false);
  const [shareMessage,setShareMessage] = useState("");
  const galleryDialog = useRef<HTMLDialogElement>(null);

  const active = product.offers.filter((offer) => offer.active);
  const current = product.kind === "simple" ? active[0]
    : active.find((offer) => selectionKey(offer.options) === selectionKey(selected));
  const starting = startingPrice(active);
  const complete = product.kind === "simple" || Object.keys(selected).length === product.attributes.length;
  const stock = current?.stock ?? 0;
  const inCart = items.find((item) => item.id === current?.id)?.quantity ?? 0;
  const remaining = Math.max(0, Math.min(stock,99) - inCart);
  const quantity = Math.min(requestedQuantity,remaining);
  const canAdd = ready && quantity > 0;

  const media = new Map<string,ProductMedia>();
  const first = product.gallery[0];
  if (first?.kind === "video") media.set(first.url,first);
  if (product.image) media.set(product.image,{ kind:"image",url:product.image });
  for (const item of product.gallery) media.set(item.url,item);
  for (const offer of active) {
    if (offer.image && !media.has(offer.image)) media.set(offer.image,offerMedia(product.gallery,offer.image));
  }
  const gallery = [...media.values()];
  const displayed = media.get(photo || current?.image || "") ?? gallery[0];
  const photos = gallery.filter((item) => item.kind === "image");
  const variant = product.attributes.map(attribute =>
    attribute.values.find(value => value.id === current?.options[attribute.id])?.name).filter(Boolean).join(" / ");
  const imageAlt = displayed && (productImageAlt(product,displayed.url) || (
    displayed.url === current?.image && variant ? `${product.title}، ${variant}` : product.title
  ));

  function stepPhoto(direction: number, items = gallery) {
    const index = displayed ? items.indexOf(displayed) : -1;
    setPhoto(items[(index + direction + items.length) % items.length].url);
  }

  function addItem() {
    if (!current || !canAdd) return;
    add({ id:current.id,productId:product.id,title:product.title,price:effectivePrice(current),
      image:media.get(current.image)?.kind === "image" ? current.image : product.image,variant,quantity },stock);
    setRequestedQuantity(1);
    setShowCartFeedback(true);
  }

  async function share() {
    const url = new URL(productUrl(product.id,product.kind === "variable" ? current?.id : undefined),window.location.origin).href;
    try {
      if (navigator.share) {
        await navigator.share({ title:product.title,url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setShareMessage("پیوند کالا کپی شد.");
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setShareMessage("کپی پیوند ممکن نشد. نشانی را از مرورگر بردارید.");
      }
    }
  }

  const status = current
    ? stock === 0 ? "ناموجود" : stock <= 3 ? `فقط ${fa(stock)} عدد مانده` : "موجود در فروشگاه"
    : complete ? "این ترکیب موجود نیست" : "ویژگی‌های کالا را انتخاب کنید";
  const { basalamUrl, alternativePurchase } = product;
  const AlternativeIcon = alternativePurchase?.type === "installment" ? CreditCard : Tag;

  return <div className="product-detail">
    <section className="pdp-gallery" aria-label="عکس و ویدئوی کالا">
      {gallery.length > 0 && <div className="pdp-thumbnails" aria-label="انتخاب عکس یا ویدئو">
        {gallery.map((item,index) => <button type="button" key={item.url} aria-label={`${item.kind === "video" ? "ویدئو" : "تصویر"} ${fa(index+1)}`}
          aria-pressed={item.url === displayed?.url} onClick={() => setPhoto(item.url)}>
          {item.kind === "video" ? <span className="pdp-video-thumbnail"><Play size={19}/></span>
            : isOptimizableProductImage(item.url) ? <Image src={item.url} alt="" width={50} height={50}/>
            : <img src={item.url} alt="" loading="lazy"/>}
        </button>)}
      </div>}
      <div className="pdp-frame">
        {displayed?.kind === "video" ? <video key={displayed.url} className="detail-image" src={displayed.url}
          controls playsInline preload="metadata" aria-label={`ویدئوی ${product.title}`}/>
          : displayed && isOptimizableProductImage(displayed.url) ? <Image className="detail-image" fill
            src={displayed.url} alt={imageAlt || product.title} fetchPriority={photo ? "auto" : "high"} loading="eager"
            sizes="(max-width: 650px) calc(100vw - 28px), (max-width: 720px) calc(100vw - 64px), (max-width: 1264px) calc(47vw - 30px), 560px"/>
          : <ProductImage className="detail-image" src={displayed?.url || ""} title={imageAlt || product.title}/>}
        <div className="pdp-gallery-tools">
          <button type="button" className="icon-link" aria-label="اشتراک‌گذاری کالا" onClick={share}><Share2 size={18}/></button>
          {displayed?.kind === "image" && <button type="button" className="icon-link" aria-label="بزرگ‌نمایی تصویر"
            onClick={() => galleryDialog.current?.showModal()}><Expand size={18}/></button>}
        </div>
        {gallery.length > 1 && <>
          <button type="button" className="icon-link gallery-prev" aria-label="تصویر قبلی" onClick={() => stepPhoto(-1)}><ChevronRight size={19}/></button>
          <button type="button" className="icon-link gallery-next" aria-label="تصویر بعدی" onClick={() => stepPhoto(1)}><ChevronLeft size={19}/></button>
        </>}
        {shareMessage && <span className="pdp-share-status" role="status">{shareMessage}</span>}
      </div>
      <dialog className="pdp-image-dialog" ref={galleryDialog} aria-label="نمای بزرگ تصویر">
        <form method="dialog"><button className="icon-link" aria-label="بستن تصویر"><X size={20}/></button></form>
        {displayed?.kind === "image" && <img src={displayed.url} alt={imageAlt || product.title} loading="lazy"/>}
        {photos.length > 1 && <div className="pdp-dialog-controls">
          <button type="button" className="icon-link" aria-label="عکس قبلی" onClick={() => stepPhoto(-1,photos)}><ChevronRight size={19}/></button>
          <span>{fa(photos.findIndex((item) => item === displayed)+1)} از {fa(photos.length)}</span>
          <button type="button" className="icon-link" aria-label="عکس بعدی" onClick={() => stepPhoto(1,photos)}><ChevronLeft size={19}/></button>
        </div>}
      </dialog>
    </section>

    <section className="pdp-buy flow" aria-label="خرید کالا">
      <div className="pdp-title">
        {category && <p>{category}</p>}
        <h1>{product.title}</h1>
      </div>
      {product.attributes.map((attribute) => <fieldset className="option-field" key={attribute.id}>
        <legend>{attribute.name}</legend><div className="options">
          {attribute.values.map((value) => {
            const available = active.some(offer => offer.stock > 0 && offer.options[attribute.id] === value.id &&
              Object.entries(selected).every(([id,choice]) => id === attribute.id || offer.options[id] === choice));
            return <button type="button" key={value.id} data-unavailable={!available} title={available ? undefined : "ناموجود"}
            aria-label={available ? value.name : `${value.name}، ناموجود`} aria-pressed={selected[attribute.id] === value.id}
            onClick={() => {
              setSelected({ ...selected,[attribute.id]:value.id });
              setRequestedQuantity(1);
              setPhoto("");
              setShowCartFeedback(false);
            }}>
            {value.name}
          </button>;
          })}
        </div>
      </fieldset>)}
      <div className="pdp-price-row" aria-live="polite">
        <p className="pdp-stock" data-stock={current && stock > 0 ? "available" : complete ? "unavailable" : undefined}>{status}</p>
        <ProductPrice offer={current ?? (!complete ? starting.offer : undefined)} from={!complete && starting.from} empty="—"/>
      </div>
      <div className="pdp-actions">
        <div className="pdp-quantity" role="group" aria-label="تعداد برای افزودن به سبد خرید">
          <span aria-hidden="true">تعداد</span>
          <div className="stepper">
            <button type="button" aria-label="افزایش تعداد" disabled={!canAdd || quantity >= remaining}
              onClick={() => setRequestedQuantity(quantity + 1)}><Plus size={16} aria-hidden="true"/></button>
            <span aria-live="polite">{fa(quantity)}</span>
            <button type="button" aria-label="کاهش تعداد" disabled={!canAdd || quantity <= 1}
              onClick={() => setRequestedQuantity(quantity - 1)}><Minus size={16} aria-hidden="true"/></button>
          </div>
        </div>
        <button type="button" className="button primary" disabled={!canAdd} onClick={addItem}>
          <ShoppingBag size={19}/> {inCart > 0 && remaining === 0 ? "سقف تعداد در سبد" : "افزودن به سبد خرید"}
        </button>
        <div className="pdp-cart-feedback" data-visible={showCartFeedback}>
          <span role="status">{showCartFeedback && <><Check size={17} aria-hidden="true"/>
            <span>کالا به سبد خرید اضافه شد. تعداد در سبد: {fa(inCart)}</span></>}</span>
          {showCartFeedback && <div className="pdp-cart-feedback-actions">
            <Link href="/cart">مشاهدهٔ سبد <ArrowLeft size={15} aria-hidden="true"/></Link>
            <button type="button" className="icon-link" aria-label="بستن پیام" onClick={() => setShowCartFeedback(false)}>
              <X size={16} aria-hidden="true"/>
            </button>
          </div>}
        </div>
      </div>
      {(basalamUrl || alternativePurchase) && <section className="pdp-purchase-links" aria-labelledby="product-purchase-links">
        <h2 id="product-purchase-links">روش‌های دیگر خرید</h2>
        {basalamUrl && <a href={basalamUrl} target="_blank" rel="noopener noreferrer">
          <Store size={20} aria-hidden="true"/>
          <span>خرید از باسلام</span>
          <ArrowLeft size={17} aria-hidden="true"/>
        </a>}
        {alternativePurchase && <a href={alternativePurchase.url} target="_blank" rel="noopener noreferrer">
          <AlternativeIcon size={20} aria-hidden="true"/>
          <span>{alternativePurchase.type === "installment" ? "خرید قسطی" : "خرید نقدی با قیمت کمتر"}</span>
          <ArrowLeft size={17} aria-hidden="true"/>
        </a>}
      </section>}
      <div className="pdp-shipping">
        <Truck size={21}/>
        <div><strong>ارسال سفارش</strong><p>هزینهٔ ارسال پس از انتخاب استان و شهر در مرحلهٔ ثبت سفارش محاسبه می‌شود.</p></div>
      </div>
      <div className="pdp-seller">
        <span className="pdp-seller-icon"><Store size={22}/></span>
        <div><strong>فروشگاه <bdi>{storeName}</bdi></strong><Link href="/#products">مشاهدهٔ کالاهای فروشگاه <ArrowLeft size={15}/></Link></div>
      </div>
    </section>

    <div className="pdp-about flow">
      <div className="pdp-perks">
        <span><CreditCard size={20}/>پرداخت با زرین‌پال</span>
        <span><PackageCheck size={20}/>خرید بدون ساخت حساب</span>
      </div>
      {(product.description || !!current?.weight) && <section className="pdp-description flow" aria-labelledby="product-description">
        <h2 id="product-description">توضیحات کالا</h2>
        {!!current?.weight && <p className="pdp-weight">وزن: {fa(current.weight)} گرم</p>}
        {product.description && <p className="description">{product.description}</p>}
      </section>}
    </div>
  </div>;
}
