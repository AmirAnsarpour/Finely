"use client";

import { FormEvent, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { BrandLogo } from "@/components/brand-logo";
import { CURRENCY_OPTIONS } from "@/components/currency-provider";
import { AppButton, AppInput, AppSelect, Field } from "@/components/ui-controls";
import { errorMessage } from "@/lib/errors";
import { seedDefaults } from "@/lib/finance";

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
      supabase.from("user_settings").upsert({ user_id: user.id, currency_code: currencyCode, theme: "system" }, { onConflict: "user_id" }),
    ]);

    if (profile.error || settings.error) {
      setMessage("ذخیره‌سازی انجام نشد. لطفاً دوباره امتحان کن.");
      setSaving(false);
      return;
    }
    try { await seedDefaults(); } catch (error) { setMessage(errorMessage(error)); setSaving(false); return; }
    router.replace("/app");
    router.refresh();
  }

  return <main className="auth">
    <BrandLogo />
    <section className="card auth__card">
      <h1>یک قدم مانده</h1>
      <p>با چند حساب و دستهٔ آماده شروع می‌کنی. همه‌چیز را بعداً می‌توانی عوض کنی.</p>
      <form className="form" onSubmit={submit}>
        <Field label="چه صدایت کنیم؟" wide><AppInput name="display_name" required maxLength={80} autoComplete="given-name" /></Field>
        <Field label="واحد پول" wide><AppSelect name="currency_code" value={currency} onValueChange={setCurrency} options={CURRENCY_OPTIONS} /></Field>
        {message && <p className="message is-error" role="alert">{message}</p>}
        <footer className="form__footer"><AppButton disabled={saving}>{saving ? "در حال آماده‌سازی…" : "شروع کن"}</AppButton></footer>
      </form>
    </section>
  </main>;
}
