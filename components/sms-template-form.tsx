"use client";

import { useActionState, useId, useState } from "react";
import { submitSmsTemplate } from "@/app/sms-actions";
import type { SmsEvent, SmsTemplate } from "@/lib/sms-settings";
import { PendingSubmitButton } from "./pending-button";

export function SmsTemplateForm({ event, title, valueLabel, template }: {
  event: SmsEvent; title: string; valueLabel: string; template: SmsTemplate;
}) {
  const [feedback, action, pending] = useActionState(submitSmsTemplate.bind(null, event), { text: "" });
  const [id, setId] = useState(String(template.templateId));
  const [parameter, setParameter] = useState(template.parameter);
  const [enabled, setEnabled] = useState(template.enabled);
  const [mobile, setMobile] = useState("");
  const titleId = useId();
  return <details className="settings-group">
    <summary id={titleId}>{title} · {template.enabled ? "فعال" : "غیرفعال"}</summary>
    <form action={action} className="flow" aria-labelledby={titleId}>
      <div className="form-grid">
        <label>شناسهٔ قالب<input name="templateId" inputMode="numeric" dir="ltr" required value={id} onChange={e => setId(e.target.value)}/></label>
        <label>نام پارامتر برای {valueLabel}<input name="parameter" dir="ltr" required maxLength={100} value={parameter} onChange={e => setParameter(e.target.value)}/></label>
      </div>
      {event !== "login" && <label><span><input name="enabled" type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)}/> ارسال خودکار {title}</span></label>}
      <PendingSubmitButton name="intent" value="save" className="button primary" pendingLabel="در حال ذخیره…">ذخیرهٔ قالب</PendingSubmitButton>
      <label>شمارهٔ موبایل برای ارسال تستی<input name="mobile" type="tel" autoComplete="off" dir="ltr" value={mobile} onChange={e => setMobile(e.target.value)}/></label>
      <PendingSubmitButton disabled={!mobile.trim() || pending} name="intent" value="test" className="button" pendingLabel="در حال ارسال…">ارسال تستی با مقادیر فعلی</PendingSubmitButton>
      {feedback.text && <p className={feedback.error ? "notice error" : "notice"} role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
    </form>
  </details>;
}
