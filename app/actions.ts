"use server";

import { redirect } from "next/navigation";
import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";
import { basalamDraft, basalamId, productReels } from "@/lib/basalam";
import { currentCustomer } from "@/lib/customer-auth";
import { login, logout, requireAdmin } from "@/lib/auth";
import { changeProductPrices, saveCategory, saveProduct } from "@/lib/catalog";
import { cancelOrder, cartAvailability, customerSchema, order, paymentProviderSchema, quote, createOrder } from "@/lib/checkout";
import { db } from "@/lib/db";
import { saveDiscount, suggestDiscountCode, type DiscountDraft } from "@/lib/discounts";
import { parseEnamadEmbed } from "@/lib/enamad";
import { isZarinpalEnabled, readCredential, saveCredential, saveZarinpalSettings, type Integration } from "@/lib/integration-settings";
import { gatewayLink, initiate, paymentMode, recheck, resumePayment, verify, validateGateway } from "@/lib/payment";
import { digipayStatus, reportDigipayDelivery } from "@/lib/digipay";
import { torobpayCredentials, torobpayStatus } from "@/lib/torobpay";
import { readZibalSettings, zibalMerchant, zibalStatus } from "@/lib/zibal";
import { saveRule } from "@/lib/shipping";
import { homeSeoTag, saveHomeSeo, saveStoreEnamad, saveStoreFooter, saveStoreIdentity, storeEnamadTag, storeFooterSchema, storeFooterTag, storeNameTag } from "@/lib/store-settings";
import { customerPaymentLabels, fa, type Quote } from "@/lib/shared";

function message(error: unknown) {
  if (error && typeof error === "object" && "code" in error) return "ذخیره انجام نشد. مقادیر واردشده را بررسی کنید.";
  return error instanceof Error ? error.message : "عملیات انجام نشد.";
}

export async function signIn(_previous: string, form: FormData) {
  const username = String(form.get("username") || "").trim();
  const password = String(form.get("password") || "");
  if (!(await login(username,password))) return "نام کاربری یا رمز عبور نادرست است.";
  redirect("/admin");
}

export async function signOut() {
  await logout();
  redirect("/admin/login");
}

export async function putStoreIdentity(_previous: { text: string; error?: boolean }, form: FormData) {
  await requireAdmin();
  const input = z.string().trim().min(1).max(60).safeParse(form.get("name"));
  if (!input.success) return { text: "نام فروشگاه باید بین ۱ تا ۶۰ نویسه باشد.", error: true };

  const logo = z.string().regex(/^(?:\/uploads\/[0-9a-f-]{36}\.(?:jpg|png|webp))?$/).safeParse(form.get("logo"));
  if (!logo.success) return { text: "تصویر لوگو معتبر نیست.", error: true };

  try {
    await saveStoreIdentity(input.data, logo.data);
  } catch {
    return { text: "مشخصات فروشگاه ذخیره نشد. دوباره تلاش کنید.", error: true };
  }
  updateTag(storeNameTag);
  return { text: "مشخصات فروشگاه ذخیره شد." };
}

export async function putHomeSeo(_previous: { text: string; error?: boolean }, form: FormData) {
  await requireAdmin();
  const title = form.get("homeSeoTitle");
  const description = form.get("homeSeoDescription");
  if (typeof title !== "string" || typeof description !== "string") {
    return { text: "اطلاعات سئوی صفحهٔ اصلی معتبر نیست.", error: true };
  }

  try {
    await saveHomeSeo(title.trim(), description.trim());
  } catch {
    return { text: "تنظیمات سئو ذخیره نشد. دوباره تلاش کنید.", error: true };
  }
  updateTag(homeSeoTag);
  return { text: "تنظیمات سئو ذخیره شد." };
}

export async function putStoreFooter(_previous: { text: string; error?: boolean }, form: FormData) {
  await requireAdmin();
  const names = form.getAll("socialName");
  const urls = form.getAll("socialUrl");
  const logos = form.getAll("socialLogo");
  if (names.length !== urls.length || names.length !== logos.length) {
    return { text: "اطلاعات شبکه‌های اجتماعی کامل نیست.", error: true };
  }
  const input = storeFooterSchema.safeParse({
    address: form.get("address"),
    phone: form.get("phone"),
    socialLinks: names.map((name, index) => ({ name, url: urls[index], logo: logos[index] })),
  });
  if (!input.success) return { text: input.error.issues[0].message, error: true };

  try {
    await saveStoreFooter(input.data);
  } catch {
    return { text: "اطلاعات فوتر ذخیره نشد. دوباره تلاش کنید.", error: true };
  }
  updateTag(storeFooterTag);
  return { text: "اطلاعات فوتر ذخیره شد." };
}

export async function putStoreEnamad(_previous: { text: string; error?: boolean }, form: FormData) {
  await requireAdmin();
  const embed = form.get("enamad");
  if (typeof embed !== "string" || (embed.trim() && !parseEnamadEmbed(embed))) {
    return { text: "کد کامل اینماد را که شامل لینک و تصویر نماد است وارد کنید.", error: true };
  }
  try {
    await saveStoreEnamad(embed.trim());
  } catch {
    return { text: "کد اینماد ذخیره نشد. دوباره تلاش کنید.", error: true };
  }
  updateTag(storeEnamadTag);
  return { text: "تنظیمات اینماد ذخیره شد." };
}

export async function putIntegration(integration: Integration, _previous: { text: string; error?: boolean }, form: FormData) {
  await requireAdmin();
  if (integration !== "zarinpal" && integration !== "sms") return { text: "سرویس معتبر نیست.", error: true };
  const raw = form.get("credential");
  const value = typeof raw === "string" ? raw.trim() : "";
  if (integration === "zarinpal" && value && !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)) {
    return { text: "شناسهٔ پذیرندهٔ زرین‌پال را با قالب UUID وارد کنید.", error: true };
  }
  if (integration === "sms" && !/^[!-~]{1,512}$/.test(value)) {
    return { text: "کلید API پنل پیامک را وارد کنید. کلید نباید فاصله داشته باشد.", error: true };
  }
  try {
    if (integration === "zarinpal") await saveZarinpalSettings(form.get("enabled") === "on", value || undefined);
    else await saveCredential(integration, value);
  } catch {
    return { text: "تنظیمات سرویس ذخیره نشد. دوباره تلاش کنید.", error: true };
  }
  revalidatePath(integration === "sms" ? "/admin/settings/sms" : "/admin/settings/payments");
  if (integration === "zarinpal") revalidatePath("/checkout");
  return { text: "تنظیمات سرویس ذخیره شد." };
}

export async function putDigipaySettings(_previous: { text: string; error?: boolean }, form: FormData) {
  await requireAdmin();
  const fields = z.object({
    clientId: z.string().trim().min(1).max(256),
    clientSecret: z.string().min(1).max(512),
    username: z.string().trim().max(256),
    password: z.string().max(512),
  }).refine(({ username, password }) => Boolean(username) === Boolean(password));
  const submitted = Object.fromEntries(["clientId", "clientSecret", "username", "password"].map(key => [key, form.get(key)]));
  const enabled = form.get("enabled") === "on";
  try {
    const stored = await readCredential("digipay");
    const values = Object.fromEntries(Object.entries(submitted).filter(([, value]) => value !== ""));
    const parsed = fields.safeParse({ username: "", password: "", ...(stored ? JSON.parse(stored) : {}), ...values });
    if (!parsed.success) return { text: "شناسه و کلید محرمانه را وارد کنید. نام کاربری و رمز عبور را با هم وارد کنید.", error: true };
    if (enabled && !parsed.data.username) return { text: "برای فعال‌سازی دیجی‌پی، اطلاعات کامل وب‌سرویس را وارد کنید.", error: true };
    await saveCredential("digipay", JSON.stringify({ ...parsed.data, enabled }));
  } catch {
    return { text: "تنظیمات دیجی‌پی ذخیره نشد. دوباره تلاش کنید.", error: true };
  }
  revalidatePath("/admin/settings/payments");
  revalidatePath("/checkout");
  return { text: "تنظیمات دیجی‌پی ذخیره شد." };
}

export async function putTorobpaySettings(_previous: { text: string; error?: boolean }, form: FormData) {
  await requireAdmin();
  try {
    const stored = await readCredential("torobpay");
    const submitted = Object.entries(torobpayCredentials.shape).map(([key]) => [key, form.get(key)] as const);
    const values = Object.fromEntries(submitted.filter(([, value]) => value !== null && value !== ""));
    const parsed = torobpayCredentials.safeParse({ ...(stored ? JSON.parse(stored) : {}), ...values });
    if (!parsed.success) return { text: "کد پذیرنده، کلید، نام کاربری و رمز عبور ترب‌پی را بررسی کنید.", error: true };
    await saveCredential("torobpay", JSON.stringify({ ...parsed.data, enabled: form.get("enabled") === "on" }));
  } catch {
    return { text: "تنظیمات ترب‌پی ذخیره نشد. دوباره تلاش کنید.", error: true };
  }
  revalidatePath("/admin/settings/payments");
  revalidatePath("/checkout");
  return { text: "تنظیمات ترب‌پی ذخیره شد." };
}

export async function putZibalSettings(_previous: { text: string; error?: boolean }, form: FormData) {
  await requireAdmin();
  const submitted = form.get("merchant");
  try {
    const entered = typeof submitted === "string" ? submitted.trim() : "";
    const merchant = zibalMerchant.safeParse(entered || (await readZibalSettings())?.merchant);
    if (!merchant.success) return { text: "کد پذیرندهٔ واقعی زیبال را وارد کنید.", error: true };
    await saveCredential("zibal", JSON.stringify({ merchant: merchant.data, enabled: form.get("enabled") === "on" }));
  } catch {
    return { text: "تنظیمات زیبال ذخیره نشد. دوباره تلاش کنید.", error: true };
  }
  revalidatePath("/admin/settings/payments");
  revalidatePath("/checkout");
  return { text: "تنظیمات زیبال ذخیره شد." };
}

export async function putCategory(_previous: { text: string; error?: boolean }, form: FormData) {
  await requireAdmin();
  try {
    await saveCategory(String(form.get("id") || ""),String(form.get("name") || ""),String(form.get("parentId") || ""),
      typeof form.get("seoSpecs") === "string" ? String(form.get("seoSpecs")) : undefined);
  } catch (error) {
    return { text:message(error), error:true };
  }
  revalidatePath("/", "layout");
  return { text:"دسته ذخیره شد." };
}

export async function previewBasalam(link: string) {
  await requireAdmin();
  const id = basalamId(link);
  if (!id) return { error:"لینک صفحهٔ کالای باسلام را وارد کنید." };
  try {
    const response = await fetch(`https://core.basalam.com/v3/products/${id}`, {
      cache:"no-store", redirect:"error", signal:AbortSignal.timeout(15000)
    });
    if (!response.ok) return { error:"دریافت کالا از باسلام انجام نشد. لینک را بررسی کنید." };
    const product = await response.json();
    const page = await fetch(new URL(new URL(link).pathname, "https://basalam.com"), {
      cache:"no-store", redirect:"error", signal:AbortSignal.timeout(15000)
    });
    if (!page.ok) return { error:"دریافت گالری کالا از باسلام انجام نشد. دوباره تلاش کنید." };
    return { draft:basalamDraft(product, productReels(await page.text(), id)) };
  } catch {
    return { error:"اطلاعات کالا از باسلام دریافت نشد. دوباره تلاش کنید." };
  }
}

export async function putProduct(input: unknown) {
  await requireAdmin();
  try {
    const id = await saveProduct(input);
    revalidatePath("/", "layout");
    return { id };
  } catch (error) {
    return { error: message(error) };
  }
}

export async function putProductPrices(form: FormData) {
  await requireAdmin();
  let count;
  try {
    count = await changeProductPrices(form);
  } catch (error) {
    return { text: message(error), error: true };
  }
  revalidatePath("/", "layout");
  return { text: `قیمت ${fa(count)} کالا به‌روزرسانی شد.` };
}

export async function putRule(input: unknown) {
  await requireAdmin();
  try {
    await saveRule(input);
    revalidatePath("/admin/shipping");
    return {};
  } catch (error) {
    return { error: message(error) };
  }
}

export async function removeRule(id: string) {
  await requireAdmin();
  await db().query("DELETE FROM shipping WHERE id=$1",[id]);
  revalidatePath("/admin/shipping");
}

export async function generateDiscountCode() {
  await requireAdmin();
  try {
    return { code: await suggestDiscountCode() };
  } catch (error) {
    return { error: message(error) };
  }
}

export async function putDiscount(existingCode: string | null, fields: DiscountDraft) {
  await requireAdmin();
  try {
    await saveDiscount({
      code: existingCode ?? fields.code,
      pricing: { kind: fields.kind, value: fields.value },
      active: fields.active,
      minSubtotal: fields.minSubtotal,
      maxDiscount: fields.maxDiscount,
    }, existingCode !== null);
  } catch (error) {
    return { error: message(error) };
  }
  revalidatePath("/admin/discounts");
  return {};
}

export async function retryPayment(id: string) {
  await requireAdmin();
  const item = await order(id);
  if (item && ["review","pending"].includes(item.status)) await recheck(item);
  revalidatePath(`/admin/orders/${id}`);
}

export async function reportAdminDigipayDelivery(id: string) {
  await requireAdmin();
  const item = await order(id);
  const reported = item && await reportDigipayDelivery(item).catch(() => false);
  const path = `/admin/orders/${id}`;
  revalidatePath(path);
  redirect(reported ? path : `${path}?fulfillment=digipay_delivery_failed`);
}

export async function cancelAdminOrder(id: string) {
  await requireAdmin();
  const adminPath = `/admin/orders/${id}`;
  if (!(await cancelOrder(id))) redirect(`${adminPath}?fulfillment=cancellation_unavailable`);
  revalidatePath("/account");
  revalidatePath(`/orders/${id}`);
  revalidatePath("/admin/orders");
  revalidatePath("/admin");
  revalidatePath(adminPath);
  redirect(adminPath);
}

export async function getCartAvailability(ids: unknown) {
  return cartAvailability(ids);
}

export async function getQuote(lines: unknown, province: unknown, city: unknown, discountCode?: unknown) {
  const location = z.string().trim().min(2).max(100).safeParse(city);
  if (!location.success) return { error: "شهر گیرنده را انتخاب کنید." };
  try {
    return { quote: await quote(lines,province,location.data,undefined,discountCode) };
  } catch (error) {
    return { error: message(error) };
  }
}

const displayed = z.object({
  subtotal: z.number().int(), shipping: z.number().int(), total: z.number().int(),
  discount: z.object({ code: z.string().max(32), amount: z.number().int().nonnegative() }).optional(),
});
type CheckoutResult = { url: string; orderId: string } | { changed: Quote } | { error: string };
const optionalGateways = {
  digipay: { label: "دیجی‌پی", availability: digipayStatus },
  torobpay: { label: "ترب‌پی", availability: torobpayStatus },
  zibal: { label: "زیبال", availability: zibalStatus },
};

export async function checkout(input: {
  lines: unknown; customer: unknown; attempt: string; shown: unknown; discountCode?: unknown; provider?: unknown;
}): Promise<CheckoutResult> {
  const customer = customerSchema.safeParse(input.customer);
  const shown = displayed.safeParse(input.shown);
  if (!customer.success) return { error: customer.error.issues[0].message };
  if (!shown.success) return { error: "مبلغ سفارش معتبر نیست. هزینهٔ ارسال را دوباره محاسبه کنید." };
  if (!z.uuid().safeParse(input.attempt).success) return { error: "شناسهٔ ثبت سفارش معتبر نیست." };
  try {
    const chosen = paymentProviderSchema.optional().safeParse(input.provider);
    if (!chosen.success) return { error: "روش پرداخت معتبر نیست." };
    const provider = shown.data.total > 0 ? chosen.data ?? "zarinpal" : "zarinpal";
    const mode = provider === "zarinpal" ? paymentMode() : "live";
    if (provider !== "zarinpal") {
      const { label, availability } = optionalGateways[provider];
      const status = await availability();
      if (status === "disabled") return { error: `درگاه ${label} فعال نیست.` };
      if (status === "requires_https") return { error: `پرداخت ${label} به نشانی HTTPS فروشگاه نیاز دارد.` };
    }
    if (provider === "zarinpal" && shown.data.total > 0) {
      if (!await isZarinpalEnabled()) return { error: "درگاه زرین‌پال غیرفعال است. روش پرداخت دیگری انتخاب کنید." };
      await validateGateway(mode);
    }
    const result = await createOrder({ customerId: (await currentCustomer())?.id, lines: input.lines, customer: customer.data,
      shown: shown.data, attempt: input.attempt, mode, provider, discountCode: input.discountCode });
    if (result.changed) return { changed: result.changed };
    const item = result.fresh && result.order.status === "pending" ? await initiate(result.order) : result.order;
    return { url: ["pending","review"].includes(item.status) ? gatewayLink(item) : `/orders/${item.id}?token=${item.secret}`, orderId: item.id };
  } catch (error) {
    return { error: message(error) };
  }
}
export async function customerPayment(id: string, token: string | null, _previous: string, form: FormData) {
  const item = await order(id);
  if (!item || !(token ? item.secret === token : item.customer_id && item.customer_id === (await currentCustomer())?.id)) {
    return "به این سفارش دسترسی ندارید.";
  }
  const action = form.get("action");
  if (action === "cancel") {
    if (!await cancelOrder(id, "customer")) return "لغو سفارش در وضعیت فعلی امکان‌پذیر نیست.";
    revalidatePath("/account");
    revalidatePath(`/orders/${id}`);
    revalidatePath("/admin/orders");
    revalidatePath(`/admin/orders/${id}`);
    return "سفارش لغو شد.";
  }
  if (action !== "check" && action !== "pay") return "عملیات معتبر نیست.";
  if (action === "pay" && item.status === "failed" && (item.payment_provider === "digipay" || item.payment_provider === "torobpay"
    || (item.payment_provider === "zarinpal" && !await isZarinpalEnabled()))) redirect("/checkout");
  let result;
  try {
    result = action === "pay" ? await resumePayment(item) : await verify(item);
  } catch (error) {
    return message(error);
  }
  revalidatePath("/account");
  revalidatePath(`/orders/${id}`);
  if (action === "pay" && result.authority && (result.status === "pending"
    || (result.status === "review" && (result.payment_provider === "zarinpal" || result.payment_provider === "digipay")))) redirect(gatewayLink(result));
  return `وضعیت پرداخت: ${customerPaymentLabels[result.status]}. ${result.message || ""}`;
}
