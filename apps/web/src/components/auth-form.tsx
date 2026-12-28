import Link from "next/link";
import { Suspense } from "react";
import { AuthNext, AuthStatus } from "@/components/auth-status";
import { BrandLogo } from "@/components/brand-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Captcha } from "@/components/captcha";
import { AppButton, AppInput, Field } from "@/components/ui-controls";

const copy = {
  login: { title: "خوش برگشتی", text: "با ایمیل و رمزت وارد شو.", action: "/auth/login", submit: "ورود" },
  signup: { title: "ساخت حساب", text: "رایگان است و کمتر از یک دقیقه طول می‌کشد.", action: "/auth/signup", submit: "ساخت حساب" },
  forgot: { title: "بازیابی رمز", text: "ایمیلت را بنویس تا لینک ساخت رمز تازه را بفرستیم.", action: "/auth/forgot", submit: "ارسال لینک" },
};

export function AuthForm({ mode }: { mode: keyof typeof copy }) {
  const { title, text, action, submit } = copy[mode];
  return <main className="auth"><ThemeToggle />
    <Link href="/"><BrandLogo /></Link>
    <section className="card auth__card">
      <h1>{title}</h1><p>{text}</p>
      <Suspense fallback={null}><AuthStatus /></Suspense>
      <form action={action} method="post" className="form">
        <Suspense fallback={null}><AuthNext /></Suspense>
        <Field label="ایمیل" wide><AppInput name="email" type="email" autoComplete="email" required dir="ltr" /></Field>
        {mode === "login" && <Field label="رمز عبور" wide><AppInput name="password" type="password" autoComplete="current-password" required dir="ltr" /></Field>}
        {mode === "signup" && <Field label="رمز عبور (حداقل ۸ کاراکتر)" wide><AppInput name="password" type="password" autoComplete="new-password" minLength={8} required dir="ltr" /></Field>}
        {mode === "signup" && <label className="trap" aria-hidden>وب‌سایت<input name="website" tabIndex={-1} autoComplete="off" /></label>}
        <Captcha />
        <footer className="form__footer"><AppButton>{submit}</AppButton></footer>
      </form>
      {mode === "signup" && <p className="hint">با ساخت حساب، <Link href="/privacy">حریم خصوصی</Link> را می‌پذیری.</p>}
      {mode === "login" ? <p className="auth__links"><Link href="/forgot-password">رمزت را فراموش کرده‌ای؟</Link><span>حساب نداری؟ <Link href="/signup">ثبت‌نام</Link></span></p> : <p className="auth__links"><span>حساب داری؟ <Link href="/login">ورود</Link></span></p>}
    </section>
  </main>;
}
