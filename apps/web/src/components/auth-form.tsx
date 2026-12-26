import Link from "next/link";
import { Suspense } from "react";
import { AuthStatus } from "@/components/auth-status";
import { BrandLogo } from "@/components/brand-logo";
import { AppButton, AppInput } from "@/components/ui-controls";
export function AuthForm() {
  return (
    <main className="auth-page">
      <Link className="wordmark" href="/"><BrandLogo /></Link>
      <section className="auth-card" aria-labelledby="auth-title">
        <h1 id="auth-title">خوش آمدی.</h1>
        <form action="/auth/login" className="auth-form" method="post">
          <label>ایمیل<AppInput name="email" type="email" autoComplete="email" required dir="ltr" /></label>
          <label>رمز عبور<AppInput name="password" type="password" autoComplete="current-password" minLength={8} required dir="ltr" /></label>
          <AppButton className="auth-form__submit">ادامه</AppButton>
        </form>
        <Suspense fallback={null}><AuthStatus /></Suspense>
      </section>
    </main>
  );
}
