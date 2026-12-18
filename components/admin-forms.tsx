"use client";
import { AmountInput } from "./amount-input";
import { useActionState, useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, Plus, Save, Sparkles, Trash2, Video, X } from "lucide-react";
import { previewBasalam, putCategory, putDigipaySettings, putHomeSeo, putIntegration, putProduct, putStoreEnamad, putStoreFooter, putStoreIdentity, putTorobpaySettings, putZibalSettings, signIn } from "@/app/actions";
import { checkProductSearchTitle, suggestProductText } from "@/app/product-seo-actions";
import { categoryOptions, categoryPath } from "@/lib/category-tree";
import { digits } from "@/lib/contact";
import { enamadCodeLimit } from "@/lib/enamad";
import { discountPercent } from "@/lib/product-pricing";
import { categorySpecifications, missingSpecifications, productSearchMetadata, seoDescriptionLimit, seoTitleLimit } from "@/lib/product-seo";
import type { CredentialSource } from "@/lib/integration-settings";
import { fa, purchaseTypes, selectionKey, type Attribute, type Category, type Offer, type Product, type PurchaseType } from "@/lib/shared";
import { offerMedia, type ProductMedia } from "@/lib/product-media";
import type { StoreFooterSettings } from "@/lib/store-settings";
import { MediaEditor } from "./media-editor";
import { MediaLibrary, uploadMedia } from "./media-library";
import { MediaPreviewButton } from "./media-preview";
import { PendingButton, PendingSubmitButton } from "./pending-button";
import { SettingsForm } from "./settings-navigation";
import { ProductImage } from "./product-image";
import { ProductImageAltField, SeoSuggestion } from "./product-seo-fields";

export function LoginForm() {
  const [error,action] = useActionState(signIn,"");
  return <form action={action} className="flow">
    <label>نام کاربری<input name="username" autoComplete="username" required dir="ltr"/></label>
    <label>رمز عبور<input name="password" type="password" autoComplete="current-password" required dir="ltr"/></label>
    {error && <p className="notice error" role="alert">{error}</p>}
    <PendingSubmitButton className="button primary" pendingLabel="در حال ورود…">ورود به پنل</PendingSubmitButton>
  </form>;
}

export function StoreIdentityForm({ name, logo }: { name: string; logo: string }) {
  const [image, setImage] = useState(logo);
  const [uploading, setUploading] = useState(false);
  const [feedback, action, pending] = useActionState(putStoreIdentity, { text: "" });
  return <SettingsForm action={action} feedback={feedback} pending={pending} className="flow">
    <label>نام فروشگاه<input key={name} name="name" dir="auto" required maxLength={60} defaultValue={name}/></label>
    <ImageField label="لوگوی وب‌سایت" image={image} onChange={setImage} onBusy={setUploading}/>
    <input type="hidden" name="logo" value={image}/>
    <PendingSubmitButton disabled={uploading} className="button primary" pendingLabel="در حال ذخیره…">ذخیرهٔ تغییرات</PendingSubmitButton>
    {feedback.text && <p className={feedback.error ? "notice error" : "notice"}
      role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
  </SettingsForm>;
}

export function HomeSeoForm({ title, description, defaultTitle, defaultDescription }: {
  title: string; description: string; defaultTitle: string; defaultDescription: string;
}) {
  const [feedback, action, pending] = useActionState(putHomeSeo, { text: "" });
  return <SettingsForm action={action} feedback={feedback} pending={pending} className="flow">
    <label>عنوان سئوی صفحهٔ اصلی
      <input key={title} name="homeSeoTitle" dir="auto" defaultValue={title} placeholder={defaultTitle}
        aria-describedby="home-seo-help"/>
    </label>
    <label>توضیحات متای صفحهٔ اصلی
      <textarea key={description} name="homeSeoDescription" dir="auto" rows={3}
        defaultValue={description} placeholder={defaultDescription} aria-describedby="home-seo-help"/>
    </label>
    <p id="home-seo-help">عنوان کامل و توضیحات کوتاهی دربارهٔ کالاهای فروشگاه بنویسید. برای استفاده از متن پیش‌فرض هر فیلد، آن را خالی ذخیره کنید.</p>
    <PendingSubmitButton className="button primary" pendingLabel="در حال ذخیره…">ذخیرهٔ تنظیمات سئو</PendingSubmitButton>
    {feedback.text && <p className={feedback.error ? "notice error" : "notice"}
      role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
  </SettingsForm>;
}

const credentialStatus: Record<CredentialSource, string> = {
  panel: "از پنل تنظیم شده است.",
  environment: "از تنظیمات محیط اجرا خوانده می‌شود.",
  missing: "هنوز تنظیم نشده است.",
};

export function IntegrationForm({ integration, source, enabled }: { source: CredentialSource } & (
  { integration: "zarinpal"; enabled: boolean } | { integration: "sms"; enabled?: never }
)) {
  const [feedback, action, pending] = useActionState(putIntegration.bind(null, integration), { text: "" });
  const payment = integration === "zarinpal";
  return <SettingsForm action={action} feedback={feedback} pending={pending} className="flow">
    <p>وضعیت فعلی — {credentialStatus[source]}</p>
    <label>{payment ? "شناسهٔ پذیرنده (Merchant ID)" : "کلید API پیامک"}
      <input name="credential" type="password" autoComplete="new-password" spellCheck={false} dir="ltr"
        required={!payment} maxLength={payment ? 36 : 512} disabled={pending}/>
    </label>
    {payment && <>
      {source !== "missing" && <p>برای حفظ شناسهٔ فعلی، این فیلد را خالی بگذارید.</p>}
      <label><input key={String(enabled)} name="enabled" type="checkbox" defaultChecked={enabled} disabled={pending}/>
        نمایش زرین‌پال در ثبت سفارش</label>
    </>}
    <PendingSubmitButton className="button primary" pendingLabel="در حال ذخیره…">
      {payment ? "ذخیرهٔ تنظیمات زرین‌پال" : "ذخیرهٔ کلید پیامک"}
    </PendingSubmitButton>
    {feedback.text && <p className={feedback.error ? "notice error" : "notice"}
      role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
  </SettingsForm>;
}

export function ZibalSettingsForm({ source, enabled }: { source: CredentialSource; enabled: boolean }) {
  const [feedback, action, pending] = useActionState(putZibalSettings, { text: "" });
  return <SettingsForm action={action} feedback={feedback} pending={pending} className="flow">
    <p>وضعیت فعلی — {credentialStatus[source]}</p>
    <fieldset className="flow" disabled={pending}>
      <label>کد پذیرنده (Merchant ID)
        <input name="merchant" type="password" autoComplete="new-password" dir="ltr"
          required={source === "missing"} maxLength={256} spellCheck={false}/>
      </label>
      {source === "panel" && <p>برای حفظ کد فعلی، این فیلد را خالی بگذارید.</p>}
      <label><input key={String(enabled)} name="enabled" type="checkbox" defaultChecked={enabled}/> نمایش زیبال در ثبت سفارش</label>
    </fieldset>
    <PendingSubmitButton className="button primary" pendingLabel="در حال ذخیره…">ذخیرهٔ تنظیمات زیبال</PendingSubmitButton>
    {feedback.text && <p className={feedback.error ? "notice error" : "notice"}
      role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
  </SettingsForm>;
}

export function InstallmentSettingsForm({ source, enabled, provider }: {
  source: CredentialSource; enabled: boolean; provider: "digipay" | "torobpay";
}) {
  const torobpay = provider === "torobpay";
  const label = torobpay ? "ترب‌پی" : "دیجی‌پی";
  const [feedback, action, pending] = useActionState(torobpay ? putTorobpaySettings : putDigipaySettings, { text: "" });
  return <SettingsForm action={action} feedback={feedback} pending={pending} className="flow" autoComplete="off">
    <p>وضعیت ذخیرهٔ اطلاعات — {credentialStatus[source]}</p>
    <fieldset className="flow" disabled={pending}>
      <label>{torobpay ? "کد پذیرنده" : "شناسهٔ کلاینت (Client ID)"}
        <input name="clientId" required={source === "missing"} maxLength={256} dir="ltr" spellCheck={false}/>
      </label>
      <label>{torobpay ? "کلید پذیرنده" : "کلید محرمانهٔ کلاینت (Client Secret)"}
        <input name="clientSecret" type="password" autoComplete="new-password" required={source === "missing"} maxLength={512} dir="ltr"/>
      </label>
      <label>نام کاربری وب‌سرویس
        <input name="username" maxLength={256} required={torobpay && source === "missing"} dir="ltr" spellCheck={false}/>
      </label>
      <label>رمز عبور وب‌سرویس
        <input name="password" type="password" autoComplete="new-password" maxLength={512} required={torobpay && source === "missing"} dir="ltr"/>
      </label>
      <label><input key={String(enabled)} name="enabled" type="checkbox" defaultChecked={enabled}/> نمایش {label} در ثبت سفارش</label>
    </fieldset>
    {!torobpay && <p>اگر هنوز نام کاربری و رمز عبور وب‌سرویس را دریافت نکرده‌اید، می‌توانید شناسه و کلید محرمانه را ذخیره کنید.</p>}
    <PendingSubmitButton className="button primary" pendingLabel="در حال ذخیره…">ذخیرهٔ تنظیمات {label}</PendingSubmitButton>
    {feedback.text && <p className={feedback.error ? "notice error" : "notice"}
      role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
  </SettingsForm>;
}

export function StoreFooterForm({ settings }: { settings: StoreFooterSettings }) {
  const [feedback, action, pending] = useActionState(putStoreFooter, { text: "" });
  const [address, setAddress] = useState(settings.address);
  const [phone, setPhone] = useState(settings.phone);
  const [links, setLinks] = useState(() => settings.socialLinks.map((link, id) => ({ ...link, id })));
  const nextId = useRef(links.length);
  const [uploads, setUploads] = useState(0);

  function updateLink(id: number, patch: Partial<StoreFooterSettings["socialLinks"][number]>) {
    setLinks(items => items.map(item => item.id === id ? { ...item, ...patch } : item));
  }

  return <SettingsForm action={action} feedback={feedback} pending={pending} className="flow">
    <fieldset className="flow" disabled={pending}>
      <label>آدرس فروشگاه<textarea name="address" rows={3} maxLength={500} dir="auto" value={address}
        onChange={event => setAddress(event.target.value)}/></label>
      <label>شمارهٔ تماس<input name="phone" type="tel" maxLength={40} dir="ltr" value={phone}
        onChange={event => setPhone(event.target.value)}/></label>
      <h3>شبکه‌های اجتماعی</h3>
      {links.map((link, index) => <fieldset className="flow footer-social-editor" key={link.id}>
        <legend>شبکهٔ اجتماعی {fa(index + 1)}</legend>
        <div className="form-grid">
          <label>نام شبکه<input name="socialName" required maxLength={60} dir="auto" value={link.name}
            onChange={event => updateLink(link.id, { name: event.target.value })}/></label>
          <label>لینک صفحه<input name="socialUrl" type="url" required maxLength={2048} dir="ltr" value={link.url}
            onChange={event => updateLink(link.id, { url: event.target.value })}/></label>
        </div>
        <input type="hidden" name="socialLogo" value={link.logo}/>
        <ImageField label="لوگوی شبکه" image={link.logo} onChange={logo => updateLink(link.id, { logo })}
          onBusy={busy => setUploads(count => count + (busy ? 1 : -1))}/>
        <button type="button" className="button danger" disabled={uploads > 0}
          onClick={() => setLinks(items => items.filter(item => item.id !== link.id))}><Trash2 size={17}/> حذف شبکه</button>
      </fieldset>)}
      <button type="button" className="button" disabled={links.length >= 12} onClick={() => {
        const id = nextId.current++;
        setLinks(items => [...items, { id, name: "", url: "", logo: "" }]);
      }}><Plus size={17}/> افزودن شبکهٔ اجتماعی</button>
    </fieldset>
    <PendingSubmitButton className="button primary" pendingLabel="در حال ذخیره…" disabled={uploads > 0}>ذخیرهٔ فوتر</PendingSubmitButton>
    {feedback.text && <p className={feedback.error ? "notice error" : "notice"}
      role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
  </SettingsForm>;
}

export function StoreEnamadForm({ embed }: { embed: string }) {
  const [feedback, action, pending] = useActionState(putStoreEnamad, { text: "" });
  const [code, setCode] = useState(embed);
  return <SettingsForm action={action} feedback={feedback} pending={pending} className="flow">
    <label>کد اینماد<textarea name="enamad" rows={5} maxLength={enamadCodeLimit} dir="ltr"
      spellCheck={false} aria-describedby="enamad-help" value={code} disabled={pending}
      onChange={event => setCode(event.target.value)}/></label>
    <p id="enamad-help">کد HTML دریافتی از اینماد را وارد کنید. برای حذف نماد از فوتر، فیلد را خالی و ذخیره کنید.</p>
    <PendingSubmitButton className="button primary" pendingLabel="در حال ذخیره…">ذخیرهٔ اینماد</PendingSubmitButton>
    {feedback.text && <p className={feedback.error ? "notice error" : "notice"}
      role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
  </SettingsForm>;
}

export function CategoryForm({ category, parents, defaultParent = "" }: {
  category?: Category; parents: ReturnType<typeof categoryOptions>; defaultParent?: string;
}) {
  const [name,setName] = useState(category?.name ?? "");
  const [parent,setParent] = useState(category ? category.parentId ?? "" : defaultParent);
  const [seoSpecs,setSeoSpecs] = useState(category?.seoSpecs ?? "");
  const [feedback,action,pending] = useActionState(async (previous: { text: string; error?: boolean }, form: FormData) => {
    const result = await putCategory(previous,form);
    if (!category && !result.error) { setName(""); setSeoSpecs(""); }
    return result;
  }, { text:"" });
  return <form action={action} className="flow">
    <input type="hidden" name="id" value={category?.id || ""}/>
    <label>نام دسته<input name="name" required maxLength={80} value={name} disabled={pending} onChange={event => setName(event.target.value)}/></label>
    <label>دستهٔ والد<select name="parentId" value={parent} disabled={pending} onChange={event => setParent(event.target.value)}>
      <option value="">بدون والد (دستهٔ اصلی)</option>
      {parents.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
    </select></label>
    <label>مشخصات پیشنهادی برای ثبت کالا
      <textarea name="seoSpecs" rows={3} maxLength={732} value={seoSpecs} disabled={pending}
        onChange={event => setSeoSpecs(event.target.value)} placeholder={"جنس\nابعاد"}/>
    </label>
    <p className="muted">هر مشخصه را در یک خط بنویسید. هنگام بررسی سئو، تکمیل این موارد برای کالاهای این دسته و زیردسته‌ها پیشنهاد می‌شود.</p>
    <PendingSubmitButton className={`button ${category ? "" : "primary"}`} pendingLabel="در حال ذخیره…">
      {category ? "ذخیرهٔ تغییرات" : "افزودن دسته"}
    </PendingSubmitButton>
    {feedback.text && <p className={`notice${feedback.error ? " error" : ""}`} role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
  </form>;
}

function ImageField({ image,onChange,onBusy,label,allowExisting = false }: {
  image: string; onChange: (url: string) => void; onBusy: (busy: boolean) => void; label: string;
  allowExisting?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [libraryOpen,setLibraryOpen] = useState(false);
  async function upload(file?: File) {
    if (!file) return;
    setError(""); setBusy(true); onBusy(true);
    try {
      const result = await uploadMedia(file);
      if (result.kind !== "image") throw new Error("برای این فیلد یک عکس انتخاب کنید.");
      onChange(result.url);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "بارگذاری تصویر انجام نشد.");
    } finally {
      setBusy(false); onBusy(false);
      if (input.current) input.current.value = "";
    }
  }
  return <div className="flow">
    <span className="field-label">{label}</span><div className="upload-inner">
      {allowExisting ? <button type="button" className="media-preview-trigger" aria-haspopup="dialog"
        aria-label={`انتخاب یا بارگذاری ${label}`} title={`انتخاب یا بارگذاری ${label}`} onClick={() => setLibraryOpen(true)}>
        {image ? <ProductImage className="upload-preview" src={image} title=""/>
          : <span className="image-empty upload-preview"><ImagePlus size={24} aria-hidden="true"/></span>}
      </button> : image ? <MediaPreviewButton className="media-preview-trigger" media={{kind:"image",url:image}} label={label}>
        <ProductImage className="upload-preview" src={image} title=""/>
      </MediaPreviewButton> : <ProductImage className="upload-preview" src={image} title={label}/>}
      {!allowExisting && <PendingButton type="button" className="button" busy={busy} pendingLabel="در حال بارگذاری…" onClick={() => input.current?.click()}>
        <ImagePlus size={17}/> بارگذاری تصویر
      </PendingButton>}
      {image && <button type="button" className="icon-link danger" aria-label="حذف تصویر" disabled={busy} onClick={() => onChange("")}><Trash2 size={18}/></button>}
    </div>
    {!allowExisting && <input type="file" ref={input} accept="image/jpeg,image/png,image/webp" hidden onChange={(event) => void upload(event.target.files?.[0])}/>}
    {error && <p className="notice error" role="alert">{error}</p>}
    {libraryOpen && <MediaLibrary imagesOnly selected={image ? [{kind:"image",url:image}] : []}
      onBusy={onBusy} onClose={() => setLibraryOpen(false)} onSelect={([media]) => onChange(media.url)}/>}
  </div>;
}

const empty: Offer = { id:"",options:{},price:0,salePrice:null,stock:0,weight:0,sku:"",image:"",active:false };
function newOffer(options: Record<string,string>): Offer {
  const id = crypto.randomUUID();
  return { ...empty,id,options,sku:`US-${id.slice(0,8)}`,active:true };
}

function VariantMediaPicker({ media, current, defaultMedia, onSelect, onClose }: {
  media: ProductMedia[]; current?: ProductMedia; defaultMedia?: ProductMedia;
  onSelect: (url: string) => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  useEffect(() => { dialog.current?.showModal(); }, []);

  const choices = current && !media.some(entry => entry.url === current.url) ? [...media,current] : media;
  function choose(url: string) {
    onSelect(url);
    dialog.current?.close();
  }
  return <dialog ref={dialog} className="admin-media-dialog" aria-labelledby={title} onClose={onClose}>
    <div className="section-head">
      <h2 id={title}>عکس یا ویدئوی ترکیب</h2>
      <button type="button" className="icon-link" aria-label="بستن انتخاب رسانهٔ ترکیب" onClick={() => dialog.current?.close()}>
        <X size={20}/>
      </button>
    </div>
    <ul className="media-library-grid variant-media-grid">
      {[{ entry:defaultMedia,label:"پیش‌فرض کالا",url:"" },...choices.map((entry,index) => ({
        entry,label:`${entry.kind === "video" ? "ویدئو" : "عکس"} ${fa(index+1)}`,url:entry.url,
      }))].map(({ entry,label,url }) => <li key={url}>
        <button type="button" className="button media-library-item" aria-pressed={(current?.url ?? "") === url}
          onClick={() => choose(url)}>
          {entry?.kind === "image" ? <img src={entry.url} alt="" loading="lazy"/>
            : entry ? <video src={`${entry.url}#t=0.1`} preload="metadata" muted playsInline aria-hidden="true"/>
            : <span className="image-empty"><ImagePlus size={20} aria-hidden="true"/></span>}
          <span>{label}</span>
        </button>
        {entry && <MediaPreviewButton media={entry} label={label} className="icon-link media-library-preview"/>}
      </li>)}
    </ul>
  </dialog>;
}

function OfferFields({ item,update,media,defaultMedia,onRemove }: {
  item: Offer; update: (patch: Partial<Offer>) => void; media?: ProductMedia[];
  defaultMedia?: ProductMedia; onRemove?: () => void;
}) {
  const [percentText,setPercentText] = useState<string | null>(null);
  const [mediaOpen,setMediaOpen] = useState(false);
  const percent = discountPercent(item);
  const currentMedia = media && item.image ? offerMedia(media,item.image) : undefined;
  const displayedMedia = currentMedia ?? defaultMedia;
  const mediaLabel = currentMedia ? "تغییر عکس یا ویدئوی ترکیب"
    : displayedMedia ? "پیش‌فرض کالا، انتخاب عکس یا ویدئوی ترکیب" : "انتخاب عکس یا ویدئوی ترکیب";
  const extraFields = <div className="flow">
    {onRemove && <label className="check"><input type="checkbox" checked={item.active}
      onChange={(event) => update({ active:event.target.checked })}/> فعال و قابل نمایش</label>}
    <div className="form-grid offer-pricing">
      <label>وزن به گرم<input type="number" required min={0} max={1000000000}
        value={item.weight} onChange={(event) => update({ weight:Number(event.target.value) })}/></label>
      <label>کد کالا<input required maxLength={80} dir="ltr" value={item.sku} onChange={(event) => update({ sku:event.target.value })}/></label>
    </div>
    {onRemove && <button type="button" className="button danger" onClick={onRemove}><Trash2 size={16}/> حذف ترکیب</button>}
  </div>;
  const offerFields = <div className="flow offer-fields">
    <div className="form-grid offer-pricing">
      <label>قیمت اصلی به تومان<AmountInput required min={item.active ? 1 : 0} value={item.price}
        onChange={price => { setPercentText(null); update({ price:price ?? 0 }); }}/></label>
      <label>قیمت با تخفیف به تومان<AmountInput min={1} max={item.price - 1} value={item.salePrice} placeholder="اختیاری"
        onChange={salePrice => { setPercentText(null); update({ salePrice }); }}/></label>
      <label>درصد تخفیف<input type="text" inputMode="decimal" dir="ltr" disabled={item.price < 2}
        value={percentText ?? (percent === null ? "" : Number(percent.toFixed(8)))}
        onChange={event => {
          const value = digits(event.target.value).replace(/[٫,]/g,".");
          if (!/^\d{0,3}(?:\.\d{0,8})?$/.test(value)) return;
          setPercentText(value);
          const entered = Number(value);
          update({ salePrice:entered > 0 ? Math.max(0,Math.round(item.price * (1 - entered / 100))) : null });
        }}
        onBlur={() => {
          if (percent !== null || item.salePrice === null) setPercentText(null);
        }}/></label>
      <label>موجودی<input type="number" required min={0} max={1000000000}
        value={item.stock} onChange={(event) => update({ stock:Number(event.target.value) })}/></label>
    </div>
    {onRemove ? <details className="product-editor-details">
      <summary>جزئیات ترکیب</summary>
      {extraFields}
    </details> : extraFields}
  </div>;
  if (!media) return offerFields;

  return <div className="variant-offer">
    <button type="button" className="icon-link variant-media-thumb" aria-haspopup="dialog"
      aria-label={mediaLabel} title={mediaLabel} onClick={() => setMediaOpen(true)}>
      {displayedMedia?.kind === "image" ? <img src={displayedMedia.url} alt="" loading="lazy"/>
        : <span className="image-empty">{displayedMedia ? <Video size={18} aria-hidden="true"/> : <ImagePlus size={18} aria-hidden="true"/>}</span>}
    </button>
    {offerFields}
    {mediaOpen && <VariantMediaPicker media={media} current={currentMedia} defaultMedia={defaultMedia}
      onSelect={image => update({ image })} onClose={() => setMediaOpen(false)}/>}
  </div>;
}

export function ProductForm({ initial,categories,storeName,storeUrl }: {
  initial?: Product; categories: Category[]; storeName: string; storeUrl: string;
}) {
  const router = useRouter();
  const [id,setId] = useState(initial?.id);
  const [published,setPublished] = useState(initial?.status === "published");
  const [savedOffers,setSavedOffers] = useState(() => new Map(initial?.offers.map(item => [item.id,item])));
  const [title,setTitle] = useState(initial?.title || "");
  const [description,setDescription] = useState(initial?.description || "");
  const [seoTitle,setSeoTitle] = useState(initial?.seoTitle || "");
  const [seoDescription,setSeoDescription] = useState(initial?.seoDescription || "");
  const [basalamUrl,setBasalamUrl] = useState(initial?.basalamUrl || "");
  const [alternativeUrl,setAlternativeUrl] = useState(initial?.alternativePurchase?.url || "");
  const [purchaseType,setPurchaseType] = useState<PurchaseType | "">(initial?.alternativePurchase?.type || "");
  const [category,setCategory] = useState(initial?.categoryId || "");
  const [image,setImage] = useState(initial?.image || "");
  const [imageAlt,setImageAlt] = useState(initial?.imageAlt || "");
  const [gallery,setGallery] = useState<ProductMedia[]>(initial?.gallery || []);
  const [kind,setKind] = useState(initial?.kind || "simple");
  const [attributes,setAttributes] = useState<Attribute[]>(initial?.attributes || []);
  const [simple,setSimple] = useState(initial?.kind === "simple" ? initial.offers[0] || empty : empty);
  const [variants,setVariants] = useState<Offer[]>(initial?.kind === "variable" ? initial.offers : []);
  const [selection,setSelection] = useState<Record<string,string>>({});
  const [attributeName,setAttributeName] = useState("");
  const [variantError,setVariantError] = useState("");
  const [feedback,setFeedback] = useState<{ error?: string; success?: string }>({});
  const [busy,setBusy] = useState(0);
  const [pending,start] = useTransition();
  const [submitting,setSubmitting] = useState<"draft" | "published">("draft");
  const [link,setLink] = useState("");
  const [importing,setImporting] = useState(false);
  const [importMessage,setImportMessage] = useState("");
  const [textPending,setTextPending] = useState(false);
  const [textResult,setTextResult] = useState<Awaited<ReturnType<typeof suggestProductText>>>();
  const [seoReview,setSeoReview] = useState(false);
  const [reviewPending,setReviewPending] = useState(false);
  const [titleReview,setTitleReview] = useState<{ title: string; duplicate?: boolean; error?: string }>();
  const cover: ProductMedia | undefined = image ? {kind:"image",url:image} : undefined;
  const variantMedia = cover && !gallery.some(entry => entry.url === cover.url) ? [cover,...gallery] : gallery;
  const defaultMedia = gallery[0]?.kind === "video" ? gallery[0] : cover ?? gallery[0];
  const categoryTrail = categoryPath(categories,category);
  const search = productSearchMetadata(title.trim(),description,storeName,seoTitle,seoDescription);
  const galleryImages = gallery.filter(entry => entry.kind === "image");
  const coverAlt = imageAlt || galleryImages.find(entry => entry.url === image)?.alt || "";
  const suggestions = textResult?.suggestions;
  const issues: { target: string; text: string }[] = [];
  if (seoReview) {
    if (!title.trim()) issues.push({ target:"product-title", text:"نام کالا را وارد کنید." });
    if (!description.trim()) issues.push({ target:"product-description", text:"توضیحی با اطلاعات این کالا بنویسید." });
    if (!seoDescription.trim() && !description.trim()) {
      issues.push({ target:"product-seo-description", text:"توضیح فعلی نتیجهٔ جست‌وجو عمومی است. خلاصه‌ای ویژهٔ این کالا بنویسید." });
    }
    if (!image && !galleryImages.length) issues.push({ target:"product-cover", text:"برای کالا عکس اضافه کنید." });
    if (image && !coverAlt.trim()) {
      issues.push({ target:"product-cover-alt", text:"عکس کارت کالا متن جایگزین ندارد." });
    }
    gallery.forEach((entry,index) => {
      if (entry.kind === "image" && entry.url !== image && !entry.alt?.trim()) {
        issues.push({ target:`product-gallery-alt-${index}`, text:`عکس ${fa(index+1)} گالری متن جایگزین ندارد.` });
      }
    });
    const specs = categorySpecifications(categoryTrail.map(item => item.seoSpecs ?? "").join("\n"));
    const missing = missingSpecifications(specs,`${title}\n${description}`,kind === "variable" ? attributes : []);
    missing.forEach(spec => issues.push({ target:"product-description", text:`در صورت کاربرد، «${spec}» را در مشخصات یا توضیحات کالا اضافه کنید.` }));
    if (titleReview?.title === search.title && titleReview.duplicate) {
      issues.push({ target:"product-seo-title", text:"یک کالای منتشرشده همین عنوان را برای نتایج جست‌وجو دارد." });
    }
  }

  async function suggestText() {
    setTextPending(true);
    setTextResult(undefined);
    try {
      setTextResult(await suggestProductText({
        title,description,category:categoryTrail.map(item => item.name).join(" / "),
        attributes:kind === "variable"
          ? attributes.map(item => ({ name:item.name,values:item.values.map(value => value.name) })) : [],
      }));
    } catch {
      setTextResult({ error:"پیشنهادهای متنی دریافت نشد. دوباره تلاش کنید." });
    } finally {
      setTextPending(false);
    }
  }

  async function reviewSeo() {
    setSeoReview(true);
    setTitleReview(undefined);
    if (!search.title) return;
    setReviewPending(true);
    try {
      setTitleReview({ title:search.title,...await checkProductSearchTitle({ id,title:search.title }) });
    } catch {
      setTitleReview({ title:search.title,error:"بررسی عنوان کالاهای منتشرشده انجام نشد." });
    } finally {
      setReviewPending(false);
    }
  }
  async function importProduct(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || busy || importing || textPending) return;
    setImporting(true);
    setImportMessage("");
    changeBusy(true);
    try {
      const sourceUrl = link.trim();
      const result = await previewBasalam(sourceUrl);
      if (!result.draft) { setImportMessage(result.error); return; }
      const draft = result.draft;
      setBasalamUrl(sourceUrl);
      setTitle(draft.title); setDescription(draft.description);
      setSeoTitle(""); setSeoDescription(""); setTextResult(undefined);
      setImage(draft.image); setImageAlt(""); setGallery(draft.gallery);
      setCategory(categories.find(item => item.name === draft.category)?.id ?? "");
      setSimple(draft.simple); setVariants(draft.variants); setAttributes(draft.attributes);
      setKind(draft.variants.length && draft.attributes.length ? "variable" : "simple");
      setAttributeName(""); setSelection({}); setVariantError(""); setFeedback({});
      setImportMessage("اطلاعات آمادهٔ ویرایش است.");
    } catch {
      setImportMessage("ارتباط با فروشگاه برقرار نشد.");
    } finally {
      setImporting(false); changeBusy(false);
    }
  }
  const changeBusy = (value: boolean) => setBusy((count) => count+(value ? 1 : -1));
  const changeAttribute = (id: string, change: (item: Attribute) => Attribute) =>
    setAttributes((before) => before.map((item) => item.id === id ? change(item) : item));

  function addAttribute() {
    const name = attributeName.trim();
    if (!name || attributes.length >= 8) return;
    if (variants.length) { setVariantError("برای افزودن ویژگی تازه ابتدا ترکیب‌ها را حذف کنید."); return; }
    if (attributes.some((attribute) => attribute.name === name)) { setVariantError("این ویژگی قبلاً اضافه شده است."); return; }
    const id = crypto.randomUUID();
    setAttributes((before) => [...before,{ id,name,values:[] }]);
    setAttributeName(""); setVariantError("");
  }
  function generate() {
    setVariantError("");
    const count = attributes.reduce((total,attribute) => total*attribute.values.length,1);
    if (!attributes.length || !count) { setVariantError("برای هر ویژگی دست‌کم یک مقدار تعریف کنید."); return; }
    if (count > 300) { setVariantError("حداکثر ۳۰۰ ترکیب قابل تعریف است. ترکیب‌ها را دستی اضافه کنید."); return; }
    const existing = new Set(variants.map((variant) => selectionKey(variant.options)));
    const combinations = attributes.reduce<Record<string,string>[]>((list,attribute) =>
      list.flatMap((entry) => attribute.values.map((value) => ({ ...entry,[attribute.id]:value.id }))),[{}]);
    setVariants([...variants,...combinations.filter((options) => !existing.has(selectionKey(options))).map(newOffer)]);
  }
  function addManual() {
    if (!attributes.length || !attributes.every((attribute) => attribute.values.some((value) => value.id === selection[attribute.id]))) {
      setVariantError("برای هر ویژگی یک مقدار انتخاب کنید."); return;
    }
    if (variants.some((item) => selectionKey(item.options) === selectionKey(selection))) {
      setVariantError("این ترکیب قبلاً ثبت شده است."); return;
    }
    if (variants.length >= 300) { setVariantError("حداکثر ۳۰۰ ترکیب قابل تعریف است."); return; }
    setVariants([...variants,newOffer({ ...selection })]); setVariantError("");
  }
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || busy) return;
    const clicked = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const status = clicked?.value === "published" ? "published" : "draft";
    setSubmitting(status);
    const offers = kind === "simple" ? [{
      ...simple,id:simple.id || crypto.randomUUID(),
      active:simple.price > 0,
    }] : variants;
    setFeedback({});
    start(async () => {
      try {
        const result = await putProduct({ id,title,description,seoTitle,seoDescription,categoryId:category,image,imageAlt,gallery,kind,status,basalamUrl,
          alternativePurchase:alternativeUrl.trim() ? { url:alternativeUrl,type:purchaseType } : null,
          attributes:kind === "simple" ? [] : attributes, offers:offers.map(item => {
            const saved = savedOffers.get(item.id);
            return { ...item, expectedStock:saved?.stock, expectedPrice:saved && { price:saved.price, salePrice:saved.salePrice } };
          }) });
        if (!result.id) { setFeedback({ error:result.error }); return; }
        setId(result.id); setSavedOffers(new Map(offers.map(item => [item.id,item])));
        if (kind === "simple") {
          setSimple({ ...offers[0],active:false });
          setAttributes([]); setVariants([]); setSelection({});
        } else {
          setSimple(empty);
        }
        setFeedback({ success:status === "draft" ? "پیش‌نویس ذخیره شد." : published ? "تغییرات ذخیره شد." : "کالا منتشر شد." });
        setPublished(status === "published");
        if (!id) router.replace(`/admin/products/${result.id}`);
        else router.refresh();
      } catch { setFeedback({ error:"ارتباط با فروشگاه برقرار نشد." }); }
    });
  }

  return <div className="flow">
    {!id && <form className="panel flow" onSubmit={importProduct}>
      <label>لینک کالای باسلام<input type="url" required dir="ltr" value={link} onChange={event => setLink(event.target.value)} disabled={pending || busy > 0}/></label>
      <PendingButton type="submit" className="button" busy={importing} pendingLabel="در حال دریافت از باسلام…"
        disabled={pending || busy > 0 || textPending}>پر کردن فرم از باسلام</PendingButton>
      {importMessage && <p role="status">{importMessage}</p>}
    </form>}
    <form onSubmit={submit} onInvalid={(event) => {
      if (event.target instanceof HTMLElement) {
        const section = event.target.closest("details");
        if (section) section.open = true;
      }
    }} className="flow editor product-editor">
    <fieldset className="panel flow" disabled={pending || busy > 0}>
      <h2>اطلاعات کالا</h2>
      <PendingButton type="button" className="button" busy={textPending} pendingLabel="در حال نوشتن پیشنهادها…"
        disabled={!title.trim()} onClick={suggestText}><Sparkles size={16}/> پیشنهاد متن با هوش مصنوعی</PendingButton>
      {textResult?.error && <p className="notice error" role="alert">{textResult.error}</p>}
      {suggestions && <p className="muted" role="status">پیشنهادها آماده‌اند. قبل از اعمال، جزئیات را با مشخصات کالا تطبیق دهید.</p>}
      <label>عنوان کالا<input id="product-title" required maxLength={150} value={title} onChange={(event) => setTitle(event.target.value)}/></label>
      <SeoSuggestion suggestion={suggestions?.title !== title ? suggestions?.title : undefined} onApply={setTitle}/>
      <label>توضیحات<textarea id="product-description" rows={4} maxLength={10000} value={description} onChange={(event) => setDescription(event.target.value)}/></label>
      <SeoSuggestion suggestion={suggestions?.description !== description ? suggestions?.description : undefined} onApply={setDescription}/>
      <div className="form-grid"><label>دسته‌بندی<select value={category} onChange={(event) => setCategory(event.target.value)}>
        <option value="">بدون دسته</option>{categoryOptions(categories).map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
        <label>نوع کالا<select value={kind} onChange={(event) => setKind(event.target.value as Product["kind"])}>
          <option value="simple">کالای ساده</option><option value="variable">کالای متغیر</option></select></label>
      </div>
      <div id="product-cover"><ImageField label="عکس کارت کالا" image={image} allowExisting onChange={url => {
        if (url !== image) setImageAlt("");
        setImage(url);
      }} onBusy={changeBusy}/></div>
      {image && <ProductImageAltField key={image} id="product-cover-alt" label="متن جایگزین عکس کارت کالا"
        url={image} title={title} alt={coverAlt} onChange={alt => {
          setImageAlt(alt);
          setGallery(before => before.map(entry => entry.kind === "image" && entry.url === image ? { ...entry,alt } : entry));
        }}/>}
    </fieldset>
    {kind === "simple" ? <fieldset className="panel flow" disabled={pending || importing}>
      <h2>قیمت و موجودی</h2><OfferFields key={simple.id} item={{ ...simple,active:false }} update={(patch) => setSimple((before) => ({ ...before,...patch }))}/>
    </fieldset> : <>
      <fieldset className="panel flow" disabled={pending || busy > 0}>
        <h2>ویژگی‌ها</h2>
        <div className="editor-inline"><label>نام ویژگی جدید<input placeholder="مثل رنگ" value={attributeName} onChange={(event) => setAttributeName(event.target.value)} maxLength={60}/></label>
          <button type="button" className="button" onClick={addAttribute}><Plus size={17}/> افزودن ویژگی</button></div>
        {attributes.map((attribute) => <AttributeEditor key={attribute.id} attribute={attribute} locked={variants.some((variant) => attribute.id in variant.options)}
          rename={(name) => changeAttribute(attribute.id,(item) => ({ ...item,name }))}
          renameValue={(id,name) => changeAttribute(attribute.id,(item) => ({ ...item,values:item.values.map((value) => value.id === id ? { ...value,name } : value) }))}
          add={(raw) => {
            const name = raw.trim();
            if (!name || attribute.values.length >= 30) return;
            if (attribute.values.some((value) => value.name === name)) { setVariantError("این مقدار قبلاً اضافه شده است."); return; }
            const id = crypto.randomUUID();
            changeAttribute(attribute.id,(item) => ({ ...item,values:[...item.values,{ id,name }] }));
            setVariantError("");
          }} remove={() => { setAttributes(attributes.filter((item) => item.id !== attribute.id)); setSelection({}); }}
          dropValue={(id) => {
            changeAttribute(attribute.id,(item) => ({ ...item,values:item.values.filter((value) => value.id !== id) }));
            setSelection({});
          }}/>)}
      </fieldset>
      <fieldset className="panel flow" disabled={pending || busy > 0}>
        <div className="section-head"><h2>ترکیب‌های کالا</h2><button type="button" className="button" onClick={generate}><Sparkles size={16}/> ساخت همهٔ ترکیب‌ها</button></div>
        {attributes.length > 0 && <div className="form-grid">{attributes.map((attribute) => <label key={attribute.id}>{attribute.name}
          <select value={selection[attribute.id] || ""} onChange={(event) => setSelection({ ...selection,[attribute.id]:event.target.value })}>
            <option value="">انتخاب مقدار</option>{attribute.values.map((value) => <option key={value.id} value={value.id}>{value.name}</option>)}
          </select></label>)}</div>}
        <button type="button" className="button" onClick={addManual}><Plus size={17}/> افزودن ترکیب دستی</button>
        {variantError && <p className="notice error" role="alert">{variantError}</p>}
        {variants.map((variant) => <fieldset className="variant" key={variant.id}>
          <legend>
            {attributes.map(a => `${a.name}: ${a.values.find(v => v.id === variant.options[a.id])?.name || "—"}`).join(" / ")}
          </legend>
          <OfferFields item={variant} media={variantMedia} defaultMedia={defaultMedia}
            update={(patch) => setVariants((before) => before.map((item) => item.id === variant.id ? { ...item,...patch } : item))}
            onRemove={() => setVariants((before) => before.filter((item) => item.id !== variant.id))}/>
        </fieldset>)}
      </fieldset>
    </>}
    <fieldset className="panel" disabled={pending || busy > 0}>
      <MediaEditor items={gallery} productTitle={title} onChange={next => {
        const nextCover = next.find(entry => entry.kind === "image" && entry.url === image);
        const previousCover = gallery.find(entry => entry.kind === "image" && entry.url === image);
        if (nextCover?.kind === "image" && previousCover?.kind === "image" && nextCover.alt !== previousCover.alt) {
          setImageAlt(nextCover.alt ?? "");
        }
        const removed = gallery.filter(old => !next.some(item => item.url === old.url)).map(item => item.url);
        if (removed.length) setVariants(before => before.map(item =>
          item.image !== image && removed.includes(item.image) ? {...item,image:""} : item));
        setGallery(next);
      }} onBusy={changeBusy}/>
    </fieldset>
    <details className="panel product-editor-details">
      <summary>سئو و نمایش در جست‌وجو</summary>
      <fieldset className="flow" disabled={pending || busy > 0}>
        <label>عنوان سئو (اختیاری)<input id="product-seo-title" value={seoTitle} maxLength={seoTitleLimit}
          onChange={event => setSeoTitle(event.target.value)}/></label>
        <SeoSuggestion suggestion={suggestions?.seoTitle !== seoTitle ? suggestions?.seoTitle : undefined} onApply={setSeoTitle}/>
        <label>توضیح متا (اختیاری)<textarea id="product-seo-description" value={seoDescription} rows={3} maxLength={seoDescriptionLimit}
          onChange={event => setSeoDescription(event.target.value)}/></label>
        <SeoSuggestion suggestion={suggestions?.seoDescription !== seoDescription ? suggestions?.seoDescription : undefined} onApply={setSeoDescription}/>
        <div className="seo-preview">
          <strong>پیش‌نمایش تقریبی نتیجهٔ جست‌وجو</strong>
          <small dir="ltr">{new URL(storeUrl).hostname}</small>
          <p><bdi>{search.title ? `${search.title} | ${storeName}` : storeName}</bdi></p>
          <p>{title.trim() || description.trim() || seoDescription.trim() ? search.description : ""}</p>
        </div>
        <PendingButton type="button" className="button" busy={reviewPending} pendingLabel="در حال بررسی عنوان…"
          onClick={reviewSeo}>بررسی قبل از انتشار</PendingButton>
        {seoReview && <div aria-live="polite">
          {issues.length > 0 ? <ul className="notice error seo-issues">{issues.map(issue => <li key={issue.text}><a href={`#${issue.target}`}>{issue.text}</a></li>)}</ul>
            : <p>در بررسی فعلی مورد قابل‌اصلاحی پیدا نشد.</p>}
          {titleReview?.title === search.title && titleReview.error && <p className="notice error">{titleReview.error}</p>}
        </div>}
      </fieldset>
    </details>
    <details className="panel product-editor-details">
      <summary>لینک‌های خرید</summary>
      <fieldset className="flow" disabled={pending || busy > 0}>
        <label>لینک خرید از باسلام (اختیاری)
          <input type="url" dir="ltr" maxLength={2048} value={basalamUrl} onChange={event => setBasalamUrl(event.target.value)}/>
        </label>
        <div className="form-grid">
          <label>لینک خرید جایگزین (اختیاری)
            <input type="url" dir="ltr" maxLength={2048} value={alternativeUrl} onChange={event => setAlternativeUrl(event.target.value)}/>
          </label>
          <label>نوع خرید جایگزین
            <select value={purchaseType} disabled={!alternativeUrl.trim()} required onChange={event => setPurchaseType(event.target.value as PurchaseType | "")}>
              <option value="">انتخاب نوع خرید</option>
              {Object.entries(purchaseTypes).map(([type,label]) => <option key={type} value={type}>{label}</option>)}
            </select>
          </label>
        </div>
      </fieldset>
    </details>
    <div className="product-editor-save">
      {feedback.error && <p className="notice error" role="alert">{feedback.error}</p>}
      {feedback.success && <p className="notice" role="status">{feedback.success}</p>}
      <div className="editor-buttons">
        <PendingButton type="submit" className="button" value="draft" disabled={pending || busy > 0}
          busy={pending && submitting === "draft"} pendingLabel="در حال ذخیره…">ذخیرهٔ پیش‌نویس</PendingButton>
        <PendingButton type="submit" className="button primary" value="published" disabled={pending || busy > 0}
          busy={pending && submitting === "published"} pendingLabel={published ? "در حال ذخیره…" : "در حال انتشار…"}>
          <Save size={17}/> {published ? "ذخیرهٔ تغییرات" : "انتشار کالا"}
        </PendingButton>
      </div>
    </div>
  </form>
  </div>;
}

function AttributeEditor({ attribute,locked,rename,renameValue,add,remove,dropValue }: {
  attribute: Attribute; locked: boolean; rename: (name: string) => void; renameValue: (id: string,name: string) => void;
  add: (value: string) => void; remove: () => void; dropValue: (id: string) => void;
}) {
  const [value,setValue] = useState("");
  return <div className="variant flow">
    <div className="editor-inline"><label>نام ویژگی<input required maxLength={60} value={attribute.name} onChange={(event) => rename(event.target.value)}/></label>
      <button type="button" disabled={locked} className="icon-link danger" aria-label="حذف ویژگی" onClick={remove}><Trash2 size={18}/></button></div>
    <div className="form-grid">{attribute.values.map((item) => <div className="editor-inline" key={item.id}>
      <label>مقدار<input required maxLength={60} value={item.name} onChange={(event) => renameValue(item.id,event.target.value)}/></label>
      <button type="button" disabled={locked} className="icon-link danger" aria-label="حذف مقدار" onClick={() => dropValue(item.id)}><Trash2 size={17}/></button>
    </div>)}</div>
    <div className="editor-inline"><label>مقدار جدید<input maxLength={60} value={value} placeholder="مثل قرمز" onChange={(event) => setValue(event.target.value)}/></label>
      <button type="button" className="button" onClick={() => { add(value); setValue(""); }}><Plus size={17}/> افزودن مقدار</button></div>
  </div>;
}
