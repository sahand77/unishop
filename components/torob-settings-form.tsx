"use client";

import { useActionState } from "react";
import { submitTorobSettings } from "@/app/torob-actions";
import { SettingsForm } from "./settings-navigation";
import { PendingSubmitButton } from "./pending-button";

export function TorobSettingsForm({ enabled, hasToken }: { enabled: boolean; hasToken: boolean }) {
  const [feedback, action, pending] = useActionState(submitTorobSettings, { text: "" });
  return <SettingsForm action={action} feedback={feedback} pending={pending} className="flow">
    <label><span><input key={String(enabled)} name="enabled" type="checkbox" defaultChecked={enabled}/> فعال‌سازی همگام‌سازی ترب</span></label>
    <label>توکن وبهوک ترب
      <input name="token" type="password" dir="ltr" autoComplete="new-password" maxLength={4096}
        placeholder={hasToken ? "برای حفظ توکن فعلی خالی بگذارید" : undefined}/>
    </label>
    {hasToken && <label><span><input name="removeToken" type="checkbox"/> حذف توکن ذخیره‌شده</span></label>}
    <PendingSubmitButton className="button primary" pendingLabel="در حال ذخیره…">ذخیرهٔ تنظیمات ترب</PendingSubmitButton>
    {feedback.text && <p className={feedback.error ? "notice error" : "notice"} role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
  </SettingsForm>;
}
