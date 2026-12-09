"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Maximize2, X } from "lucide-react";
import type { ProductMedia } from "@/lib/product-media";

function MediaPreviewDialog({ media, label, onClose, onSelect }: {
  media: ProductMedia; label: string; onClose: () => void; onSelect?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return <dialog ref={dialog} className="admin-media-dialog admin-media-preview" aria-labelledby={title}
    onCancel={event => event.stopPropagation()}
    onClose={event => {
      event.stopPropagation();
      onClose();
    }}>
    <div className="section-head">
      <h2 id={title}>{label}</h2>
      <button type="button" className="icon-link" aria-label="بستن پیش‌نمایش"
        onClick={() => dialog.current?.close()}><X size={20} aria-hidden="true"/></button>
    </div>
    {failed ? <p className="notice error" role="alert">پیش‌نمایش فایل در دسترس نیست.</p>
      : media.kind === "video"
        ? <video src={media.url} controls playsInline preload="metadata" aria-label={label} onError={() => setFailed(true)}/>
        : <img src={media.url} alt={media.alt || label} onError={() => setFailed(true)}/>}
    {onSelect && <button type="button" className="button primary" onClick={() => {
      dialog.current?.close();
      onSelect();
    }}>انتخاب عکس</button>}
  </dialog>;
}

export function MediaPreviewButton({ media, label, className = "icon-link", children, onSelect }: {
  media: ProductMedia; label: string; className?: string; children?: ReactNode; onSelect?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const action = `پیش‌نمایش ${label}`;

  return <>
    <button type="button" className={className} aria-label={action} aria-haspopup="dialog"
      title={action} onClick={() => setOpen(true)}>
      {children ?? <Maximize2 size={17} aria-hidden="true"/>}
    </button>
    {open && <MediaPreviewDialog media={media} label={label} onClose={() => setOpen(false)} onSelect={onSelect}/>}
  </>;
}
