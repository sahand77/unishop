"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { ImagePlus, X } from "lucide-react";
import { pageNumbers } from "@/lib/pagination";
import type { ProductMedia } from "@/lib/product-media";
import { fa } from "@/lib/shared";
import { MediaPreviewButton } from "./media-preview";
import { PendingButton } from "./pending-button";

type MediaPage = { items: ProductMedia[]; nextCursors: string[] };

export async function uploadMedia(file: File): Promise<ProductMedia> {
  const response = await fetch("/api/uploads",{
    method:"POST", headers:{ "Content-Type":"application/octet-stream" }, body:file,
  });
  if (response.status === 413) throw new Error("حجم فایل از سقف مجاز آپلود بیشتر است.");
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    throw new Error(result?.error || "بارگذاری فایل انجام نشد.");
  }
  return response.json();
}

export function MediaLibrary({ selected, imagesOnly = false, onSelect, onBusy, onClose }: {
  selected: ProductMedia[];
  imagesOnly?: boolean;
  onSelect: (media: ProductMedia[]) => void;
  onBusy: (busy: boolean) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const title = useId();
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const page = cursors.length;
  const cursor = cursors[page - 1];
  const [result, setResult] = useState<MediaPage | null>(null);
  const [failed, setFailed] = useState(false);
  const nextPages = result?.nextCursors.length ?? 0;
  const loading = !result && !failed;
  const [progress,setProgress] = useState("");
  const [errors,setErrors] = useState<string[]>([]);
  const select = useRef(onSelect);
  useLayoutEffect(() => { select.current = onSelect; }, [onSelect]);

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

  function changePage(target: number) {
    setResult(null);
    setFailed(false);
    setCursors([...cursors, ...(result?.nextCursors ?? [])].slice(0, target));
  }

  async function addFiles(files: File[]) {
    if (!files.length) return;
    const added: ProductMedia[] = [];
    const failures: string[] = [];
    onBusy(true);
    try {
      for (const [index,file] of files.entries()) {
        setProgress(`بارگذاری ${fa(index+1)} از ${fa(files.length)}`);
        try {
          const media = await uploadMedia(file);
          if (imagesOnly && media.kind !== "image") throw new Error("برای این فیلد یک عکس انتخاب کنید.");
          added.push(media);
        } catch (error) {
          failures.push(`${file.name} · ${error instanceof Error ? error.message : "بارگذاری انجام نشد."}`);
        }
      }
      if (added.length) select.current(added);
      setErrors(failures);
      if (!failures.length) dialog.current?.close();
    } finally {
      onBusy(false);
      setProgress("");
    }
  }

  return <dialog ref={dialog} className="admin-media-dialog" aria-labelledby={title} onClose={onClose}
    onCancel={event => { if (progress) event.preventDefault(); }}>
    <div className="section-head">
      <h2 id={title}>{imagesOnly ? "انتخاب یا بارگذاری عکس" : "انتخاب یا بارگذاری عکس و ویدئو"}</h2>
      <button type="button" className="icon-link" aria-label="بستن فهرست رسانه‌ها" disabled={!!progress} onClick={() => dialog.current?.close()}>
        <X size={20}/>
      </button>
    </div>
    <input ref={input} type="file" hidden multiple={!imagesOnly}
      accept={imagesOnly ? "image/jpeg,image/png,image/webp" : "image/jpeg,image/png,image/webp,video/mp4,video/webm,.mp4,.webm"}
      onChange={event => {
        const files = Array.from(event.target.files || []);
        event.target.value = "";
        void addFiles(files);
      }}/>
    <PendingButton type="button" className="button" busy={!!progress} pendingLabel={progress}
      onClick={() => input.current?.click()}><ImagePlus size={18}/> بارگذاری فایل جدید</PendingButton>
    {errors.length > 0 && <ul className="notice error" role="alert">{errors.map((error,index) => <li key={index}>{error}</li>)}</ul>}
    {failed && <p className="notice error" role="alert">دریافت فهرست رسانه‌ها انجام نشد.</p>}
    {loading && <p role="status">در حال دریافت فهرست رسانه‌ها…</p>}
    {result && result.items.length === 0 && <p role="status">در این صفحه فایلی وجود ندارد.</p>}
    {result && result.items.length > 0 && <ul className="media-library-grid">
      {result.items.map((media, index) => {
        const added = selected.some(item => item.url === media.url);
        const label = `${media.kind === "image" ? "عکس" : "ویدئو"} ${fa(index + 1)}`;
        if (imagesOnly) return <li key={media.url}>
          <MediaPreviewButton media={media} label={label} className="button media-library-item"
            onSelect={added || progress ? undefined : () => {
              onSelect([media]);
              dialog.current?.close();
            }}>
            <img src={media.url} loading="lazy" alt=""/>
            <span>{added ? "انتخاب شده" : label}</span>
          </MediaPreviewButton>
        </li>;

        return <li key={media.url}>
          <button type="button" className="button media-library-item" disabled={added || !!progress}
            onClick={() => onSelect([media])} aria-label={`${added ? "اضافه شده" : "انتخاب"}، ${label}`}>
            {media.kind === "image" ? <img src={media.url} loading="lazy" alt=""/>
              : <video src={`${media.url}#t=0.1`} preload="metadata" muted aria-hidden="true"/>}
            <span>{added ? "اضافه شده" : label}</span>
          </button>
          <MediaPreviewButton media={media} label={label} className="icon-link media-library-preview"/>
        </li>;
      })}
    </ul>}
    {(page > 1 || nextPages > 0) && <nav className="media-library-pages" aria-label="صفحه‌بندی رسانه‌ها">
      <button type="button" className="button" disabled={page === 1 || loading}
        onClick={() => changePage(page - 1)}>صفحهٔ قبل</button>
      <div className="pagination-numbers">
        {pageNumbers(page, nextPages).map(number => number === page
          ? <span key={number} className="button primary" aria-current="page" aria-label={`صفحهٔ ${fa(number)}`}>{fa(number)}</span>
          : <button key={number} type="button" className="button" aria-label={`صفحهٔ ${fa(number)}`} disabled={loading}
            onClick={() => changePage(number)}>{fa(number)}</button>)}
      </div>
      <button type="button" className="button" disabled={nextPages === 0}
        onClick={() => changePage(page + 1)}>صفحهٔ بعد</button>
    </nav>}
  </dialog>;
}
