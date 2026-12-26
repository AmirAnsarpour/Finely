"use client";

import { FormEvent, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { AppButton, AppInput, AppSelect } from "@/components/ui-controls";

export function OnboardingForm() {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [currency, setCurrency] = useState("IRT");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    const form = new FormData(event.currentTarget);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      setMessage("نشست ورود پیدا نشد. دوباره وارد شو.");
      setSaving(false);
      return;
    }

    const displayName = String(form.get("display_name") ?? "").trim();
    const currencyCode = currency;
    const [profile, settings] = await Promise.all([
      supabase.from("profiles").upsert({ id: user.id, display_name: displayName }, { onConflict: "id" }),
      supabase.from("user_settings").upsert({ user_id: user.id, currency_code: currencyCode }, { onConflict: "user_id" }),
    ]);

    if (profile.error || settings.error) {
      setMessage("ذخیره‌سازی انجام نشد. لطفاً دوباره امتحان کن.");
      setSaving(false);
      return;
    }
    router.replace("/app");
    router.refresh();
  }

  return <main className="auth-page">
    <section className="auth-card" aria-labelledby="onboarding-title">
      <p className="eyebrow">FIRST, MAKE IT YOURS</p>
      <h1 id="onboarding-title">فضایت را شخصی کن.</h1>
      <p className="auth-card__intro">این انتخاب‌ها را هر زمان از تنظیمات می‌توانی عوض کنی.</p>
      <form className="auth-form" onSubmit={submit}>
        <label>نامی که نمایش داده می‌شود<AppInput name="display_name" required maxLength={80} placeholder="مثلاً امیر" /></label>
        <label>واحد پول اصلی<AppSelect name="currency_code" value={currency} onValueChange={setCurrency} options={[{ value: "IRT", label: "تومان" }, { value: "IRR", label: "ریال" }, { value: "USD", label: "دلار" }, { value: "EUR", label: "یورو" }]} /></label>
        <AppButton className="auth-form__submit" disabled={saving}>{saving ? "در حال ذخیره…" : "ورود به Finely"}</AppButton>
        {message && <p className="auth-form__message" role="status">{message}</p>}
      </form>
    </section>
  </main>;
}
