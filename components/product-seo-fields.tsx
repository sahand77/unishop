"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { suggestProductImageAlt } from "@/app/product-seo-actions";
import { PendingButton } from "./pending-button";

export function SeoSuggestion({ suggestion, onApply }: { suggestion?: string; onApply: (value: string) => void }) {
  if (!suggestion) return null;
  return <div className="seo-suggestion">
    <p className="description">{suggestion}</p>
    <button type="button" className="button" onClick={() => onApply(suggestion)}>اعمال پیشنهاد</button>
  </div>;
}

export function ProductImageAltField({ label, url, title, alt, onChange, id, compact = false }: {
  label: string; url: string; title: string; alt: string; onChange: (value: string) => void; id?: string; compact?: boolean;
}) {
  const fallbackId = useId();
  const inputId = id ?? fallbackId;
  const [pending,setPending] = useState(false);
  const [error,setError] = useState("");
  const editVersion = useRef(0);
  const latest = useRef({ alt,onChange });
  useLayoutEffect(() => {
    latest.current = { alt,onChange };
  }, [alt,onChange]);

  async function suggest() {
    setPending(true);
    setError("");
    const version = editVersion.current;
    try {
      const result = await suggestProductImageAlt({ url,title });
      if (result.error) setError(result.error);
      if (result.alt && editVersion.current === version && latest.current.alt === alt) latest.current.onChange(result.alt);
    } catch {
      setError("پیشنهاد متن جایگزین دریافت نشد. دوباره تلاش کنید.");
    } finally {
      setPending(false);
    }
  }

  return <div className="media-editor-alt flow">
    {!compact && <label htmlFor={inputId}>{label}</label>}
    <div className="media-alt-input">
      <input id={inputId} value={alt} aria-label={compact ? label : undefined}
        placeholder={compact ? "متن جایگزین" : undefined} onChange={event => {
        editVersion.current++;
        onChange(event.target.value);
      }} maxLength={250}/>
      <PendingButton type="button" className="icon-link" busy={pending} pendingLabel=""
        aria-label={`تولید ${label} با هوش مصنوعی`} title="تولید متن جایگزین با هوش مصنوعی" onClick={suggest}>
        <Sparkles size={18} aria-hidden="true"/>
      </PendingButton>
    </div>
    {error && <p className="notice error" role="alert">{error}</p>}
  </div>;
}
