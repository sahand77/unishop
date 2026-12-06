"use client";

import { useEffect, useId, useRef, useState } from "react";
import { X } from "lucide-react";
import type { ProductMedia } from "@/lib/product-media";
import { fa } from "@/lib/shared";

type MediaPage = { items: ProductMedia[]; nextCursor: string | null };

export function MediaLibrary({ selected, imagesOnly = false, onSelect, onClose }: {
  selected: ProductMedia[];
  imagesOnly?: boolean;
  onSelect: (media: ProductMedia) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const page = cursors.length;
  const cursor = cursors[page - 1];
  const [result, setResult] = useState<MediaPage | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams();
    if (cursor) params.set("cursor", cursor);
    if (imagesOnly) params.set("kind", "image");
    fetch(`/api/uploads?${params}`, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error("Could not load media");
        const data: MediaPage = await response.json();
        if (!controller.signal.aborted) setResult(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [cursor, imagesOnly]);

  function changePage(next: (string | null)[]) {
    setResult(null);
    setFailed(false);
    setCursors(next);
  }

  return <dialog ref={dialog} className="admin-media-dialog" aria-labelledby={title} onClose={onClose}>
    <div className="section-head">
      <h2 id={title}>انتخاب از رسانه‌های موجود</h2>
      <button type="button" className="icon-link" aria-label="بستن فهرست رسانه‌ها" onClick={() => dialog.current?.close()}>
        <X size={20}/>
      </button>
    </div>
    {failed && <p className="notice error" role="alert">دریافت فهرست رسانه‌ها انجام نشد.</p>}
    {!failed && !result && <p role="status">در حال دریافت فهرست رسانه‌ها…</p>}
    {result && result.items.length === 0 && <p role="status">در این صفحه فایلی وجود ندارد.</p>}
    {result && result.items.length > 0 && <ul className="media-library-grid">
      {result.items.map((media, index) => {
        const added = selected.some(item => item.url === media.url);
        const label = `${media.kind === "image" ? "عکس" : "ویدئو"} ${fa(index + 1)}`;
        return <li key={media.url}>
          <button type="button" className="button media-library-item" disabled={added}
            onClick={() => {
              onSelect(media);
              if (imagesOnly) dialog.current?.close();
            }} aria-label={`${added ? "اضافه شده" : "انتخاب"}، ${label}`}>
            {media.kind === "image" ? <img src={media.url} loading="lazy" alt=""/>
              : <video src={`${media.url}#t=0.1`} preload="metadata" muted aria-hidden="true"/>}
            <span>{added ? "اضافه شده" : label}</span>
          </button>
        </li>;
      })}
    </ul>}
    {(page > 1 || result?.nextCursor) && <div className="media-library-pages">
      <button type="button" className="button" disabled={page === 1 || (!result && !failed)}
        onClick={() => changePage(cursors.slice(0, -1))}>صفحهٔ قبل</button>
      <span>صفحهٔ {fa(page)}</span>
      <button type="button" className="button" disabled={!result?.nextCursor}
        onClick={() => { if (result?.nextCursor) changePage([...cursors, result.nextCursor]); }}>صفحهٔ بعد</button>
    </div>}
  </dialog>;
}
