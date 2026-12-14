import Link from "next/link";
import { OrderDate } from "@/components/order-date";
import { ProductPagination } from "@/components/product-pagination";
import { requireAdmin } from "@/lib/auth";
import { fa, money } from "@/lib/shared";
import { shoppingCartPage } from "@/lib/shopping-carts";

const path = "/admin/carts";

export default async function AdminCarts({ searchParams }: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  await requireAdmin();
  const { page: value } = await searchParams;
  const requested = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : 1;
  const page = requested > 0 && requested < 1_000_000_000 ? requested : 1;
  const { items: carts, nextPages } = await shoppingCartPage(page);

  return <div className="flow">
    <h1>سبدهای خرید</h1>
    <p className="muted">سبدهای غیرخالی فروشگاه بر اساس آخرین تغییر. مبلغ‌ها بر اساس قیمت فعلی کالاها هستند.</p>
    <div className="panel table-wrap">
      {carts.length ? <table>
        <thead><tr><th>خریدار</th><th>آخرین تغییر</th><th>تعداد اقلام</th><th>جمع کالاها</th><th>محتوای سبد</th></tr></thead>
        <tbody>{carts.map(({ id, mobile, updated, items }) => {
          const quantity = items.reduce((sum, item) => sum + item.quantity, 0);
          const total = items.every(item => item.price !== null)
            ? items.reduce((sum, item) => sum + (item.price ?? 0) * item.quantity, 0) : null;
          return <tr key={id}>
            <td>{mobile ? <bdi dir="ltr">{mobile}</bdi> : "مهمان"}</td>
            <td><OrderDate created={updated.getTime()}/></td>
            <td>{fa(quantity)}</td>
            <td>{total === null ? "—" : money(total)}</td>
            <td><details className="variant">
              <summary>مشاهدهٔ کالاها</summary>
              <ul className="flow">
                {items.map(item => <li key={item.id}>
                  {item.productId ? <Link href={`/admin/products/${item.productId}`}>{item.title}</Link> : "کالای حذف‌شده"}
                  {item.variant && <span> · {item.variant}</span>}
                  <div className="muted">{fa(item.quantity)} عدد{item.price !== null && ` · هر عدد ${money(item.price)}`}</div>
                  {!item.purchasable && <span className="badge failed">این تعداد قابل سفارش نیست</span>}
                </li>)}
              </ul>
            </details></td>
          </tr>;
        })}</tbody>
      </table> : <p className="muted">{page === 1 ? "هنوز سبد خرید غیرخالی ثبت نشده است." : "در این صفحه سبد خریدی وجود ندارد."}</p>}
    </div>
    <ProductPagination page={page} nextPages={nextPages} href={number => number === 1 ? path : `${path}?page=${number}`}
      label="صفحه‌بندی سبدهای خرید"/>
  </div>;
}
