"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { keepNext } from "@/lib/safe-next";

const notices: Record<string, string> = {
  "confirm-email": "اگر این ایمیل تازه است، لینک تأیید را برایش فرستادیم. اگر قبلاً حساب داشته‌ای، از «ورود» استفاده کن.",
  "reset-sent": "اگر حسابی با این ایمیل باشد، لینک ساخت رمز تازه برایش ارسال شد.",
  deleted: "داده‌هایت پاک شد. ممنون که Finely را امتحان کردی.",
  "deleted-data": "داده‌هایت در Finely پاک شد. خود ورودت ماند، چون به سرویس دیگری هم وصل است.",
  "signed-out": "از این دستگاه خارج شدی. دوباره وارد شو.",
};
const errors: Record<string, string> = {
  credentials: "ایمیل یا رمز عبور درست نیست.",
  unconfirmed: "ایمیلت هنوز تأیید نشده است. لینک تأیید را در صندوق ورودی‌ات باز کن.",
  exists: "با این ایمیل قبلاً حساب ساخته شده است. وارد شو یا رمزت را بازیابی کن.",
  weak: "رمز عبور باید حداقل ۸ کاراکتر و سخت‌حدس باشد.",
  busy: "سرور الان شلوغ است. یک دقیقهٔ دیگر دوباره امتحان کن.",
  captcha: "نتوانستیم مطمئن شویم که ربات نیستی. دوباره امتحان کن.",
  rate: "تعداد تلاش‌ها زیاد بود. چند دقیقهٔ دیگر امتحان کن.",
  confirm: "این لینک منقضی شده یا قبلاً استفاده شده است.",
};

export function AuthStatus() {
  const params = useSearchParams(); const error = params.get("error"); const notice = notices[params.get("notice") ?? ""];
  if (error) return <p className="message is-error" role="alert">{errors[error] ?? "انجام نشد. کمی بعد دوباره امتحان کن."}</p>;
  return notice ? <p className="message" role="status">{notice}</p> : null;
}

/** Carries the page the visitor was heading to through the login form, and keeps it in the browser for someone who first has to make an account. */
export function AuthNext() {
  const next = useSearchParams().get("next");
  useEffect(() => { if (next) keepNext(next); }, [next]);
  return next ? <input type="hidden" name="next" value={next} /> : null;
}
