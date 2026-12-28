"use client";

import { FormEvent, useState } from "react";
import { BrandLogo } from "@/components/brand-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { AppButton, AppInput, Field } from "@/components/ui-controls";
import { createClient } from "@/lib/supabase/client";
import { UserError } from "@/lib/errors";
import { useAction } from "@/lib/hooks";

export function ResetPasswordForm() {
  const { busy, error, run } = useAction(); const [password, setPassword] = useState(""); const [repeat, setRepeat] = useState("");
  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      if (password !== repeat) throw new UserError("تکرار رمز با رمز جدید یکسان نیست.");
      const result = await createClient().auth.updateUser({ password }); if (result.error) throw result.error;
      window.location.replace("/app");
    });
  }
  return <main className="auth"><ThemeToggle /><BrandLogo /><section className="card auth__card"><h1>رمز تازه</h1><p>یک رمز جدید برای حسابت انتخاب کن.</p><form className="form" onSubmit={submit}>
    <Field label="رمز جدید (حداقل ۸ کاراکتر)" wide><AppInput type="password" dir="ltr" autoComplete="new-password" minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} /></Field>
    <Field label="تکرار رمز" wide><AppInput type="password" dir="ltr" autoComplete="new-password" minLength={8} required value={repeat} onChange={(event) => setRepeat(event.target.value)} /></Field>
    {error && <p className="message is-error" role="alert">{error}</p>}
    <footer className="form__footer"><AppButton disabled={busy}>{busy ? "در حال ذخیره…" : "ذخیره و ورود"}</AppButton></footer>
  </form></section></main>;
}
