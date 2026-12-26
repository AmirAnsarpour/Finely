"use client";

import { useSearchParams } from "next/navigation";

export function AuthStatus() {
  const searchParams = useSearchParams();
  const error = searchParams.get("error");
  const notice = searchParams.get("notice");
  if (notice === "confirm-email") return <p className="auth-form__message" role="status">لینک تأیید به ایمیلت ارسال شد. بعد از تأیید، راه‌اندازی حسابت را ادامه می‌دهی.</p>;
  if (error) return <p className="auth-form__message" role="alert">ورود یا ساخت حساب انجام نشد. ایمیل و رمز را بررسی کن و دوباره تلاش کن.</p>;
  return null;
}
