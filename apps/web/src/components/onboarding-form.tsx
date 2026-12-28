"use client";

import { FormEvent, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { BrandLogo } from "@/components/brand-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { CURRENCY_OPTIONS } from "@/components/currency-provider";
import { DateField } from "@/components/app-date-picker";
import { salaryRule } from "@/components/daily-card";
import { AppAmountInput, AppButton, AppInput, AppSelect, Field } from "@/components/ui-controls";
import { saveRule } from "@/lib/recurring";
import { errorMessage, isMissing, must } from "@/lib/errors";
import { seedDefaults } from "@/lib/finance";
import { takeNext } from "@/lib/safe-next";

export function OnboardingForm() {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [currency, setCurrency] = useState("IRT"); const [money, setMoney] = useState(""); const [salary, setSalary] = useState(""); const [payday, setPayday] = useState(""); const ruleId = useRef(""); const unit = currency === "IRR" ? "ریال" : "تومان";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    const form = new FormData(event.currentTarget);
    const { data: { session } } = await supabase.auth.getSession(); const user = session?.user;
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
    try {
      await seedDefaults(); const divisor = currencyCode === "IRR" ? 1 : 10; const [accounts, categories] = await Promise.all([supabase.from("accounts").select("*").order("created_at"), supabase.from("categories").select("*")]); const bank = must(accounts)?.[0];
      if (bank && money) must(await supabase.from("accounts").update({ opening_balance: Number(money) * divisor }).eq("id", bank.id).eq("opening_balance", 0));
      if (salary && payday) await saveRule(salaryRule({ accounts: accounts.data ?? [], categories: categories.data ?? [] }, Number(salary) * divisor, payday, "jalali", ruleId.current ||= crypto.randomUUID())).catch((error) => { if (!isMissing(error)) throw error; });
    } catch (error) { setMessage(errorMessage(error)); setSaving(false); return; }
    router.replace(takeNext());
    router.refresh();
  }

  return <main className="auth"><ThemeToggle />
    <BrandLogo />
    <section className="card auth__card">
      <h1>یک قدم مانده</h1>
      <p>سه عدد بنویس تا همین الان بگوییم امروز چقدر می‌توانی خرج کنی. حدودی هم کافی است و بعداً عوض می‌شود.</p>
      <form className="form" onSubmit={submit}>
        <Field label="چه صدایت کنیم؟" wide><AppInput name="display_name" required maxLength={80} autoComplete="given-name" /></Field>
        <Field label="واحد پول" wide><AppSelect name="currency_code" value={currency} onValueChange={setCurrency} options={CURRENCY_OPTIONS} /></Field>
        <Field label={`الان چقدر پول داری؟ (${unit}، اختیاری)`} wide><AppAmountInput value={money} onValueChange={setMoney} placeholder="۰" /></Field>
        <Field label={`حقوق ماهانه (${unit}، اختیاری)`}><AppAmountInput value={salary} onValueChange={setSalary} placeholder="۰" /></Field>
        <DateField label="حقوق بعدی کی می‌آید؟" optional value={payday} onChange={setPayday} />
        {message && <p className="message is-error" role="alert">{message}</p>}
        <footer className="form__footer"><AppButton disabled={saving}>{saving ? "در حال آماده‌سازی…" : "شروع کن"}</AppButton></footer>
      </form>
    </section>
  </main>;
}
