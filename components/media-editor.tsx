"use client";

import { useEffect, useId, useRef, useState, type DragEvent } from "react";
import { GripVertical, ImagePlus, Play, Trash2, X } from "lucide-react";
import type { ProductMedia } from "@/lib/product-media";
import { fa } from "@/lib/shared";
import { MediaLibrary } from "./media-library";
import { ProductImageAltField } from "./product-seo-fields";

export type ShowMediaPreview = (media: ProductMedia, label: string, onSelect?: () => void) => void;

export function MediaPreviewDialog({ media, label, onSelect, onClose }: {
  media: ProductMedia; label: string; onSelect?: () => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  function close() {
    dialog.current?.close();
    onClose();
  }

  return <dialog ref={dialog} className="admin-media-dialog" aria-labelledby={title} onCancel={event => {
    event.preventDefault();
    close();
  }}>
    <div className="section-head">
      <h2 id={title}>{label}</h2>
      <button type="button" className="icon-link" aria-label="بستن پیش‌نمایش" onClick={close}><X size={20}/></button>
    </div>
    {media.kind === "video" ? <video src={media.url} controls playsInline preload="metadata" aria-label={label}/>
      : <img src={media.url} alt={label}/>}
    {onSelect && <button type="button" className="button primary" onClick={() => {
      onSelect();
      close();
    }}>انتخاب برای ترکیب</button>}
  </dialog>;
}

export function MediaEditor({ items,onChange,onBusy,onPreview,productTitle }: {
  items: ProductMedia[]; onChange: (items: ProductMedia[]) => void; onBusy: (busy: boolean) => void;
  onPreview: ShowMediaPreview; productTitle: string;
}) {
  const [libraryOpen,setLibraryOpen] = useState(false);
  const [draggedUrl,setDraggedUrl] = useState("");
  const [dropIndex,setDropIndex] = useState<number | null>(null);
  const draggedIndex = items.findIndex(item => item.url === draggedUrl);

  function move(from: number, to: number) {
    if (from === to || to < 0 || to >= items.length) return;
    const reordered = [...items];
    const [item] = reordered.splice(from,1);
    reordered.splice(to,0,item);
    onChange(reordered);
  }

  function endDrag() {
    setDraggedUrl("");
    setDropIndex(null);
  }

  function insertionIndex(event: DragEvent<HTMLOListElement>) {
    const tile = event.target instanceof Element ? event.target.closest("li") : null;
    if (!tile || tile.parentElement !== event.currentTarget) return dropIndex;

    const index = Array.from(event.currentTarget.children).indexOf(tile);
    const { left,width } = tile.getBoundingClientRect();
    const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
    const firstHalf = rtl ? event.clientX > left + width / 2 : event.clientX < left + width / 2;
    return index + Number(!firstHalf);
  }

  return <section className="media-editor" aria-labelledby="gallery-editor-title">
    <header className="section-head media-editor-header">
      <h2 id="gallery-editor-title">گالری کالا</h2>
      <button type="button" className="button" aria-haspopup="dialog" onClick={() => setLibraryOpen(true)}>
        <ImagePlus size={17} aria-hidden="true"/> افزودن عکس و ویدئو
      </button>
    </header>
    {!items.length && <div className="media-editor-empty">
      <ImagePlus size={22} aria-hidden="true"/>
      <p>هنوز عکس یا ویدئویی اضافه نشده است.</p>
    </div>}
    {items.length > 0 && <ol className="media-editor-list"
      onDragOver={event => {
        if (draggedIndex === -1) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        setDropIndex(insertionIndex(event));
      }}
      onDragLeave={event => {
        if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDropIndex(null);
      }}
      onDrop={event => {
        if (draggedIndex === -1) return;
        event.preventDefault();
        const index = insertionIndex(event);
        if (index !== null) move(draggedIndex,index > draggedIndex ? index - 1 : index);
        endDrag();
      }}>
    {items.map((item,index) => {
      const label = `${item.kind === "image" ? "عکس" : "ویدئو"} ${fa(index+1)}`;
      const showDrop = dropIndex !== draggedIndex && dropIndex !== draggedIndex + 1;
      const dropEdge = !showDrop ? undefined : dropIndex === index ? "before"
        : dropIndex === items.length && index === items.length - 1 ? "after" : undefined;
      return <li className="media-editor-card" key={item.url} data-dragging={index === draggedIndex || undefined} data-drop-edge={dropEdge}>
        <div className="media-editor-card-visual">
          <button type="button" className="media-editor-preview" aria-label={`پیش‌نمایش ${label}`} aria-haspopup="dialog"
            onClick={() => onPreview(item,label)}>
            {item.kind === "image" ? <img src={item.url} alt="" draggable={false} loading="lazy"/> : <>
              <video src={`${item.url}#t=0.1`} preload="metadata" muted playsInline aria-hidden="true"/>
              <span className="media-editor-play"><Play size={16} fill="currentColor" aria-hidden="true"/></span>
            </>}
          </button>
          {item.kind === "image" && <span className="media-editor-badge">{label}</span>}
        </div>
        <div className="media-editor-actions">
          <button className="icon-link media-drag-handle" type="button" draggable={items.length > 1} disabled={items.length < 2}
            aria-label={`جابه‌جایی ${label}`} aria-keyshortcuts="ArrowUp ArrowDown" title="برای جابه‌جایی بکشید"
            onDragStart={event => {
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData("application/x-unishop-media",item.url);
              const row = event.currentTarget.closest("li");
              if (row) {
                const { left,top } = row.getBoundingClientRect();
                event.dataTransfer.setDragImage(row,event.clientX - left,event.clientY - top);
              }
              setDraggedUrl(item.url);
            }} onDragEnd={endDrag}
            onKeyDown={event => {
              const offset = event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
              if (!offset) return;
              event.preventDefault();
              const handle = event.currentTarget;
              move(index,index + offset);
              requestAnimationFrame(() => handle.focus());
            }}><GripVertical size={17} aria-hidden="true"/></button>
          <button className="icon-link danger" type="button" aria-label={`حذف فایل ${fa(index+1)}`} title={`حذف ${label}`}
            onClick={() => onChange(items.filter((entry) => entry.url !== item.url))}><Trash2 size={15} aria-hidden="true"/></button>
        </div>
        <div className="media-editor-card-footer">
          {item.kind === "image" ? <ProductImageAltField compact id={`product-gallery-alt-${index}`} label={`متن جایگزین ${label}`}
            url={item.url} title={productTitle} alt={item.alt ?? ""}
            onChange={alt => onChange(items.map(entry => entry === item ? { ...item,alt } : entry))}/>
            : <span className="media-editor-video-label">{label}</span>}
        </div>
      </li>;
    })}
    </ol>}
    {libraryOpen && <MediaLibrary selected={items} onBusy={onBusy} onClose={() => setLibraryOpen(false)}
      onSelect={media => onChange([...items,...media])}/>}
  </section>;
}
