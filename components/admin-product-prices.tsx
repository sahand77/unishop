"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { putProductPrices } from "@/app/actions";
import { fa, type Offer, type Product } from "@/lib/shared";
import { AmountInput } from "./amount-input";
import { ProductImage } from "./product-image";
import { ProductPrice } from "./product-price";

type ProductRow = Pick<Product, "id" | "title" | "image" | "kind" | "status"> & {
  category: string;
  offer?: Pick<Offer, "price" | "salePrice">;
  from: boolean;
};

export function AdminProductPrices({ items }: { items: ProductRow[] }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [mode, setMode] = useState("percent");
  const [direction, setDirection] = useState("increase");
  const [percentage, setPercentage] = useState("");
  const [amount, setAmount] = useState<number | null>(null);
  const [feedback, action, pending] = useActionState(async (_: { text: string; error?: boolean }, form: FormData) => {
    const result = await putProductPrices(form);
    if (!result.error) {
      setSelected([]);
      setPercentage("");
      setAmount(null);
    }
    return result;
  }, { text: "" });
  const eligible = items.filter(item => item.offer).map(item => item.id);
  const allSelected = eligible.length > 0 && selected.length === eligible.length;
  const percent = mode === "percent";

  return <form className="flow" action={action}>
    <fieldset className="flow" disabled={pending}>
      <section className="panel flow" aria-labelledby="bulk-price-heading">
        <h2 id="bulk-price-heading">تغییر گروهی قیمت</h2>
        <p className="muted">کالاها را از جدول انتخاب کنید. تغییر روی قیمت اصلی و قیمت با تخفیفِ همهٔ تنوع‌های قیمت‌دار اعمال می‌شود.</p>
        <div className="form-grid bulk-price-fields">
          <label>عملیات<select name="direction" value={direction} onChange={event => setDirection(event.target.value)}>
            <option value="increase">افزایش</option>
            <option value="decrease">کاهش</option>
          </select></label>
          <label>نوع تغییر<select name="mode" value={mode} onChange={event => {
            setMode(event.target.value);
            setPercentage("");
            setAmount(null);
          }}>
            <option value="percent">درصدی</option>
            <option value="fixed">مبلغ ثابت</option>
          </select></label>
          <label>{percent ? "درصد تغییر" : "مبلغ تغییر به تومان"}
            {percent ? <input name="value" type="text" inputMode="decimal" dir="ltr" maxLength={14}
              required value={percentage} onChange={event => setPercentage(event.target.value)}/>
              : <AmountInput name="value" required min={1} value={amount} onChange={setAmount}/>}
          </label>
        </div>
        <div className="bulk-price-submit">
          <button type="submit" className="button primary" disabled={!selected.length}>
            {pending ? "در حال تغییر قیمت…" : "اعمال تغییر قیمت"}
          </button>
          <span className="muted" aria-live="polite">{fa(selected.length)} کالای انتخاب‌شده</span>
        </div>
        {feedback.text && <p className={feedback.error ? "notice error" : "notice"}
          role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
      </section>
      <div className="panel table-wrap">
        <table>
          <thead><tr>
            <th><input type="checkbox" aria-label="انتخاب همهٔ کالاهای قیمت‌دار این صفحه"
              ref={input => { if (input) input.indeterminate = selected.length > 0 && !allSelected; }}
              checked={allSelected} disabled={!eligible.length} onChange={() => setSelected(allSelected ? [] : eligible)}/></th>
            <th>کالا</th><th>نوع</th><th>دسته</th><th>قیمت</th><th>وضعیت</th><th>عملیات</th>
          </tr></thead>
          <tbody>{items.map(item => <tr key={item.id}>
            <td><input type="checkbox" name="productId" value={item.id} aria-label={`انتخاب ${item.title}`}
              checked={selected.includes(item.id)} disabled={!item.offer}
              onChange={event => {
                const checked = event.target.checked;
                setSelected(ids => checked ? [...ids, item.id] : ids.filter(id => id !== item.id));
              }}/></td>
            <td><div className="table-product"><ProductImage src={item.image} title={item.title}/><strong>{item.title}</strong></div></td>
            <td>{item.kind === "simple" ? "ساده" : "متغیر"}</td>
            <td>{item.category}</td>
            <td><ProductPrice offer={item.offer} from={item.from} empty="بدون قیمت"/></td>
            <td><span className={`badge ${item.status === "published" ? "paid" : "pending"}`}>
              {item.status === "published" ? "منتشر شده" : "پیش‌نویس"}
            </span></td>
            <td><Link href={`/admin/products/${item.id}`}>ویرایش</Link></td>
          </tr>)}</tbody>
        </table>
      </div>
    </fieldset>
  </form>;
}
