"use client";

import { useId, useState } from "react";
import { suggestProductImageAlt } from "@/app/product-seo-actions";
import { PendingButton } from "./pending-button";

export function SeoSuggestion({ suggestion, onApply }: { suggestion?: string; onApply: (value: string) => void }) {
  if (!suggestion) return null;
  return <div className="seo-suggestion">
    <p className="description">{suggestion}</p>
    <button type="button" className="button" onClick={() => onApply(suggestion)}>اعمال پیشنهاد</button>
  </div>;
}

export function ProductImageAltField({ label, url, title, alt, onChange, id }: {
  label: string; url: string; title: string; alt: string; onChange: (value: string) => void; id?: string;
}) {
  const fallbackId = useId();
  const inputId = id ?? fallbackId;
  const [pending,setPending] = useState(false);
  const [result,setResult] = useState<{ alt?: string; error?: string }>();

  async function suggest() {
    setPending(true);
    setResult(undefined);
    try {
      setResult(await suggestProductImageAlt({ url,title }));
    } catch {
      setResult({ error:"پیشنهاد متن جایگزین دریافت نشد. دوباره تلاش کنید." });
    } finally {
      setPending(false);
    }
  }

  return <div className="media-editor-alt flow">
    <label htmlFor={inputId}>{label}</label>
    <input id={inputId} value={alt} onChange={event => onChange(event.target.value)} maxLength={250}/>
    <PendingButton type="button" className="button" busy={pending} pendingLabel="در حال بررسی عکس…"
      aria-label={`پیشنهاد برای ${label}`} onClick={suggest}>پیشنهاد متن جایگزین</PendingButton>
    <div aria-live="polite">
      {result?.error && <p className="notice error">{result.error}</p>}
      <SeoSuggestion suggestion={result?.alt !== alt ? result?.alt : undefined} onApply={onChange}/>
    </div>
  </div>;
}
