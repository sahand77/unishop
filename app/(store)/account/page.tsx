import { ClearPaidCart } from "@/components/store-interactions";
import { CustomerPayment } from "@/components/customer-payment";
import Link from "next/link";
import { ArrowLeft, ChevronDown, ImageOff, MapPin, Package, ShoppingBag } from "lucide-react";
import { redirect } from "next/navigation";
import { currentCustomer } from "@/lib/customer-auth";
import { customerLogout } from "@/app/customer-actions";
import { addresses, customerOrders } from "@/lib/profile";
import { AddressForm } from "@/components/address-form";
import { PendingSubmitButton } from "@/components/pending-button";
import { OrderDate } from "@/components/order-date";
import { ProductImage } from "@/components/product-image";
import { money, customerPaymentLabels, fa, fulfillmentLabels } from "@/lib/shared";
import styles from "./orders.module.css";

export const metadata = { referrer: "strict-origin" } as const;
const previewLimit = 4;

export default async function AccountPage({searchParams}: {searchParams: Promise<{error?: string}>}) {
  const customer = await currentCustomer();
  if (!customer) redirect("/login");
  const [saved, orders] = await Promise.all([addresses(customer.id), customerOrders(customer.id)]);
  return <main className={`wrap interior flow ${styles.account}`}><section className="panel flow"><h1>حساب کاربری</h1><p>با شمارهٔ <bdi>{customer.mobile}</bdi> وارد شده‌اید.</p><form action={customerLogout}>
    <PendingSubmitButton className="button" pendingLabel="در حال خروج…">خروج از حساب</PendingSubmitButton></form></section>
    <section className={styles.orders} aria-labelledby="account-orders">
      <header className={styles.sectionHeader}>
        <h2 id="account-orders">سفارش‌های من</h2>
        {orders.length > 0 && <span>{fa(orders.length)} سفارش</span>}
      </header>
      {!orders.length && <div className={styles.empty}>
        <ShoppingBag size={26} aria-hidden="true"/>
        <p>هنوز سفارشی ثبت نکرده‌اید.</p>
        <Link className="button primary" href="/#products">دیدن محصولات <ArrowLeft size={16} aria-hidden="true"/></Link>
      </div>}
      {orders.map(order => <details className={styles.order} key={order.id}>
        <summary className={styles.orderHeader}>
          <span className={styles.summaryTop}>
            <span className={styles.orderIdentity}>
              <span className={styles.orderIcon}><Package size={22} aria-hidden="true"/></span>
              <span>
                <strong>سفارش <bdi>{order.id.slice(0,8)}</bdi></strong>
                <span className={styles.orderDate}>تاریخ ثبت <OrderDate created={Number(order.created)}/></span>
              </span>
            </span>
            <span className={styles.summaryMeta}>
              <strong>{money(order.quote.total)}</strong>
              <span className={`badge ${order.fulfillment_status} ${styles.status}`}>
                {fulfillmentLabels[order.fulfillment_status]}
              </span>
            </span>
          </span>
          {order.quote.items.length > 0 && <span className={styles.preview} aria-hidden="true">
            {order.quote.items.slice(0, previewLimit).map(item =>
              <span className={styles.thumbnail} key={item.id}>
                {item.image ? <img src={item.image} alt="" loading="lazy"/> : <ImageOff size={16}/>}
              </span>
            )}
            {order.quote.items.length > previewLimit &&
              <bdi className={styles.moreItems} dir="ltr">+{fa(order.quote.items.length - previewLimit)}</bdi>}
          </span>}
          <ChevronDown size={20} className={styles.chevron} aria-hidden="true"/>
        </summary>
        <ul className={styles.items} aria-label="اقلام سفارش">
          {order.quote.items.map(item => <li className={styles.item} key={item.id}>
            <div className={styles.thumbnail} aria-hidden="true"><ProductImage src={item.image} title=""/></div>
            <div className={styles.itemInfo}>
              <strong>{item.title}</strong>
              {item.variant && <span>{item.variant}</span>}
            </div>
            <span className={styles.quantity}>{fa(item.quantity)} عدد</span>
          </li>)}
        </ul>
        <div className={styles.shippingAddress}>
          <MapPin size={20} aria-hidden="true"/>
          <div>
            <strong>آدرس ارسال</strong>
            <p>{[order.recipient.province, order.recipient.city, order.recipient.address].filter(Boolean).join("، ")}</p>
            <p>گیرنده {order.recipient.name}{order.recipient.postalCode && <> · کد پستی <bdi>{order.recipient.postalCode}</bdi></>}</p>
          </div>
        </div>
        <footer className={styles.orderFooter}>
          {order.tracking_code && <div className={styles.tracking}>
            <span>کد رهگیری مرسوله</span><bdi>{order.tracking_code}</bdi>
          </div>}
          {(order.status !== "canceled" || order.fulfillment_status !== "canceled") && <span className={`badge ${order.status} ${styles.status} ${styles.payment}`}>
            {customerPaymentLabels[order.status]}
          </span>}
        </footer>
        {order.status === "paid" && <ClearPaidCart orderId={order.id} customerId={customer.id}/>}
        {order.status !== "paid" && order.fulfillment_status !== "canceled" && <div className={styles.paymentActions}>
          <CustomerPayment id={order.id}/>
        </div>}
      </details>)}
    </section>
    <section className="panel flow" id="addresses"><h2>آدرس‌ها و گیرنده‌ها</h2>
      {(await searchParams).error && <p role="alert">{(await searchParams).error}</p>}
      {saved.map(a => <details key={a.id}><summary>{a.recipient.name} · {a.recipient.city}، {a.recipient.address}</summary><AddressForm address={a}/></details>)}
      <details><summary>افزودن آدرس</summary><AddressForm/></details>
    </section></main>;
}
