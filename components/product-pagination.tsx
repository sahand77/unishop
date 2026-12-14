import Link from "next/link";
import { pageNumbers } from "@/lib/pagination";
import { fa } from "@/lib/shared";

export function ProductPagination({ page, nextPages, href, label = "صفحه‌بندی کالاها" }: {
  page: number;
  nextPages: number;
  href: (page: number) => string;
  label?: string;
}) {
  if (page === 1 && nextPages === 0) return null;

  return <nav className="product-pagination" aria-label={label}>
    {page > 1 && <Link className="button" href={href(page - 1)} rel="prev">صفحهٔ قبل</Link>}
    <div className="pagination-numbers">
      {pageNumbers(page, nextPages).map(number => number === page
        ? <span key={number} className="button primary" aria-current="page" aria-label={`صفحهٔ ${fa(number)}`}>{fa(number)}</span>
        : <Link key={number} className="button" href={href(number)} aria-label={`صفحهٔ ${fa(number)}`}>{fa(number)}</Link>)}
    </div>
    {nextPages > 0 && <Link className="button" href={href(page + 1)} rel="next">صفحهٔ بعد</Link>}
  </nav>;
}
