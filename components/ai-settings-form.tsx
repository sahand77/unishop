"use client";

import { useActionState, useState } from "react";
import { submitAiSettings } from "@/app/ai-settings-actions";
import type { AiSettings } from "@/lib/ai-settings";
import { SettingsForm } from "./settings-navigation";
import { PendingSubmitButton } from "./pending-button";

export function AiSettingsForm({ settings }: { settings: AiSettings }) {
  const [endpoint, setEndpoint] = useState(settings.endpoint);
  const [model, setModel] = useState(settings.model);
  const [apiKey, setApiKey] = useState("");
  const [removeKey, setRemoveKey] = useState(false);
  const [feedback, action, pending] = useActionState(async (previous: { text: string; error?: boolean }, form: FormData) => {
    const result = await submitAiSettings(previous, form);
    if (form.get("intent") !== "test" && !result.error) {
      setApiKey("");
      setRemoveKey(false);
    }
    return result;
  }, { text: "" });

  return <SettingsForm action={action} feedback={feedback} pending={pending} className="flow" aria-label="تنظیمات اتصال هوش مصنوعی">
    <div className="form-grid">
      <label>آدرس endpoint
        <input name="endpoint" dir="ltr" type="url" required readOnly={pending} maxLength={2048} value={endpoint}
          onChange={event => setEndpoint(event.target.value)} placeholder="https://api.example.com/v1/chat/completions"
          aria-describedby="ai-endpoint-help"/>
      </label>
      <label>شناسهٔ مدل
        <input name="model" dir="ltr" required readOnly={pending} maxLength={200} value={model}
          onChange={event => setModel(event.target.value)}/>
      </label>
    </div>
    <p id="ai-endpoint-help" className="muted">آدرس کامل Chat Completions سازگار با OpenAI را با HTTPS وارد کنید.</p>
    <label>کلید API (اختیاری)
      <input name="apiKey" dir="ltr" type="password" autoComplete="new-password" readOnly={pending} maxLength={2048}
        value={apiKey} onChange={event => setApiKey(event.target.value)} disabled={removeKey}
        aria-describedby={settings.hasApiKey ? "ai-key-help" : undefined}/>
    </label>
    {settings.hasApiKey && <>
      <p id="ai-key-help" className="muted">کلید ذخیره‌شده فقط برای همان آدرس استفاده می‌شود. با ذخیرهٔ آدرس جدید، کلید قبلی حذف می‌شود.</p>
      <label className="check"><input type="checkbox" name="removeKey" checked={removeKey} disabled={pending}
        onChange={event => setRemoveKey(event.target.checked)}/> حذف کلید ذخیره‌شده</label>
    </>}
    <div className="editor-buttons">
      <PendingSubmitButton disabled={pending} name="intent" value="save" className="button primary" pendingLabel="در حال ذخیره…">ذخیرهٔ تنظیمات</PendingSubmitButton>
      <PendingSubmitButton disabled={pending} name="intent" value="test" className="button" pendingLabel="در حال تست…">تست اتصال</PendingSubmitButton>
    </div>
    <p className="muted">تست اتصال با مقادیر فعلی فرم یک پیام نمونه به مدل می‌فرستد و تنظیمات را ذخیره نمی‌کند.</p>
    {feedback.text && <p className={feedback.error ? "notice error" : "notice"} role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
  </SettingsForm>;
}
