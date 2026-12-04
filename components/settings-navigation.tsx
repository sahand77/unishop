"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, Fragment, useContext, useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";

const sections = [
  { href: "/admin/settings/store", label: "فروشگاه" },
  { href: "/admin/settings/payments", label: "پرداخت" },
  { href: "/admin/settings/sms", label: "پیامک" },
  { href: "/admin/settings/connections", label: "اتصال‌ها" },
];
const DirtyForms = createContext<Set<HTMLFormElement> | null>(null);
const DiscardChanges = createContext<(() => void) | null>(null);

export function SettingsNavigation({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [dirtyForms] = useState(() => new Set<HTMLFormElement>());

  useEffect(() => {
    function confirmLeaving(event: MouseEvent) {
      if (!dirtyForms.size || event.defaultPrevented || event.button !== 0 ||
        event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || link.download || (link.target && link.target !== "_self")) return;
      if (link.origin !== location.origin || link.pathname === location.pathname) return;
      if (!window.confirm("تغییرات ذخیره نشده‌اند. از این صفحه خارج می‌شوید؟")) event.preventDefault();
    }

    function beforeUnload(event: BeforeUnloadEvent) {
      if (dirtyForms.size) event.preventDefault();
    }

    document.addEventListener("click", confirmLeaving, true);
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      document.removeEventListener("click", confirmLeaving, true);
      window.removeEventListener("beforeunload", beforeUnload);
    };
  }, [dirtyForms]);

  return <div className="settings-layout">
    <nav className="settings-nav panel" aria-label="بخش‌های تنظیمات">
      <ul>{sections.map(({ href, label }) => <li key={href}>
        <Link href={href} aria-current={href === pathname ? "page" : undefined}>{label}</Link>
      </li>)}</ul>
    </nav>
    <div className="settings-content flow">
      <DirtyForms.Provider value={dirtyForms}>{children}</DirtyForms.Provider>
    </div>
  </div>;
}

export function SettingsFormBoundary({ children }: { children: ReactNode }) {
  const [version, setVersion] = useState(0);
  return <DiscardChanges.Provider value={() => setVersion(value => value + 1)}>
    <Fragment key={version}>{children}</Fragment>
  </DiscardChanges.Provider>;
}

function settingsFields(form: HTMLFormElement) {
  return Array.from(form.elements).flatMap(field => {
    if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement) ||
      !field.name || field.name.startsWith("$ACTION_") || field.hasAttribute("data-settings-ignore") ||
      ["file", "submit", "button", "reset"].includes(field.type)) return [];
    const value = field instanceof HTMLInputElement && ["checkbox", "radio"].includes(field.type) ? field.checked : field.value;
    return [{ field, value }];
  });
}

function snapshot(form: HTMLFormElement) {
  return JSON.stringify(settingsFields(form).map(({ field, value }) => [field.name, value]));
}

export function SettingsForm({ children, feedback, pending, ...props }: ComponentProps<"form"> & {
  feedback: { text: string; error?: boolean };
  pending: boolean;
}) {
  const dirtyForms = useContext(DirtyForms);
  const discard = useContext(DiscardChanges);
  const formRef = useRef<HTMLFormElement>(null);
  const baseline = useRef("");
  const submission = useRef<{ fields: ReturnType<typeof settingsFields>; test: boolean } | null>(null);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    const form = formRef.current!;
    baseline.current = snapshot(form);

    function trackChanges() {
      const changed = snapshot(form) !== baseline.current;
      setDirty(changed);
      if (changed) dirtyForms?.add(form);
      else dirtyForms?.delete(form);
    }

    const observer = new MutationObserver(trackChanges);
    observer.observe(form, { childList: true, subtree: true, attributes: true, attributeFilter: ["value", "checked"] });
    form.addEventListener("input", trackChanges);
    form.addEventListener("change", trackChanges);
    return () => {
      observer.disconnect();
      form.removeEventListener("input", trackChanges);
      form.removeEventListener("change", trackChanges);
      dirtyForms?.delete(form);
    };
  }, [dirtyForms]);

  useEffect(() => {
    const form = formRef.current;
    const submitted = submission.current;
    if (!form || !submitted || pending || !feedback.text) return;
    submission.current = null;

    if (feedback.error || submitted.test) {
      // React resets uncontrolled fields after a completed form action.
      for (const { field, value } of submitted.fields) {
        if (typeof value === "boolean" && field instanceof HTMLInputElement) field.checked = value;
        else if (typeof value === "string") field.value = value;
      }
    } else {
      baseline.current = snapshot(form);
    }

    const changed = snapshot(form) !== baseline.current;
    setDirty(changed);
    if (changed) dirtyForms?.add(form);
    else dirtyForms?.delete(form);
  }, [dirtyForms, feedback, pending]);

  return <form {...props} ref={formRef} onSubmit={event => {
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    submission.current = {
      fields: settingsFields(event.currentTarget),
      test: submitter instanceof HTMLButtonElement && submitter.value === "test",
    };
  }}>
    <fieldset className="flow" disabled={pending}>
      {children}
      {dirty && discard && <div className="settings-edit-state">
        <span className="muted" role="status">تغییرات ذخیره نشده‌اند.</span>
        <button type="button" className="button" onClick={discard}>لغو تغییرات</button>
      </div>}
    </fieldset>
  </form>;
}
