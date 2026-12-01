import Link from "next/link";
import { orders } from "@/lib/checkout";
import { fulfillmentLabels,money,paymentLabels } from "@/lib/shared";
import { requireAdmin } from "@/lib/auth";
import { OrderDate } from "@/components/order-date";

export default async function Orders() {
  await requireAdmin();
  const list = await orders();
  return <div className="flow"><h1>سفارش‌ها</h1><div className="panel table-wrap">
    {list.length ? <table><thead><tr><th>شماره</th><th>تاریخ ثبت</th><th>گیرنده</th><th>مبلغ</th><th>وضعیت پرداخت</th><th>وضعیت سفارش</th><th>عملیات</th></tr></thead>
      <tbody>{list.map((item) => <tr key={item.id}><td><bdi>{item.id.slice(0,8)}</bdi></td><td><OrderDate created={item.created}/></td><td>{item.customer.name}</td>
        <td>{money(item.quote.total)}</td><td><span className={`badge ${item.status}`}>{paymentLabels[item.status]}</span></td>
        <td><span className={`badge ${item.fulfillment_status}`}>{fulfillmentLabels[item.fulfillment_status]}</span></td>
        <td><Link href={`/admin/orders/${item.id}`}>جزئیات</Link></td></tr>)}</tbody></table>
      : <p className="muted">هنوز سفارشی ثبت نشده است.</p>}</div></div>;
}
