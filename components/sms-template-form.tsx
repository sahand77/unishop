"use client";

import { useActionState, useId, useState } from "react";
import { submitSmsTemplate } from "@/app/sms-actions";
import type { SmsEvent, SmsTemplate } from "@/lib/sms-settings";
import { PendingSubmitButton } from "./pending-button";
import { SettingsForm, SettingsFormBoundary } from "./settings-navigation";

type TemplateProps = {
  event: SmsEvent; title: string; valueLabel: string; template: SmsTemplate;
  lastTest?: { at: string; date: string; message: string };
};

export function SmsTemplateForm({ lastTest, ...props }: TemplateProps) {
  const titleId = useId();
  return <details className="settings-group">
    <summary id={titleId}>{props.title} · {props.template.enabled ? "فعال" : "غیرفعال"}</summary>
    <div className="flow">
      {lastTest && <p className="muted">آخرین تست در <time dateTime={lastTest.at}>{lastTest.date}</time> — {lastTest.message}</p>}
      <SettingsFormBoundary><TemplateFields {...props} titleId={titleId}/></SettingsFormBoundary>
    </div>
  </details>;
}

function TemplateFields({ event, valueLabel, title, template, titleId }: Omit<TemplateProps, "lastTest"> & { titleId: string }) {
  const [feedback, action, pending] = useActionState(submitSmsTemplate.bind(null, event), { text: "" });
  const [id, setId] = useState(String(template.templateId));
  const [parameter, setParameter] = useState(template.parameter);
  const [enabled, setEnabled] = useState(template.enabled);
  const [mobile, setMobile] = useState("");
  return <SettingsForm action={action} feedback={feedback} pending={pending} className="flow" aria-labelledby={titleId}>
      <div className="form-grid">
        <label>شناسهٔ قالب<input name="templateId" inputMode="numeric" dir="ltr" required value={id} onChange={e => setId(e.target.value)}/></label>
        <label>نام پارامتر برای {valueLabel}<input name="parameter" dir="ltr" required maxLength={100} value={parameter} onChange={e => setParameter(e.target.value)}/></label>
      </div>
      {event !== "login" && <label><span><input name="enabled" type="checkbox" checked={enabled} onChange={e => setEnabled(e.target.checked)}/> ارسال خودکار {title}</span></label>}
      <PendingSubmitButton name="intent" value="save" className="button primary" pendingLabel="در حال ذخیره…">ذخیرهٔ قالب</PendingSubmitButton>
      <label>شمارهٔ موبایل برای ارسال تستی<input name="mobile" type="tel" autoComplete="off" dir="ltr" data-settings-ignore value={mobile} onChange={e => setMobile(e.target.value)}/></label>
      <PendingSubmitButton disabled={!mobile.trim() || pending} name="intent" value="test" className="button" pendingLabel="در حال ارسال…">ارسال تستی با مقادیر فعلی</PendingSubmitButton>
      {feedback.text && <p className={feedback.error ? "notice error" : "notice"} role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
  </SettingsForm>;
}
