"use client";

export default function ErrorPage({ retry }: { error: Error; retry: () => void }) {
  return <main className="auth"><section className="card auth__card"><h1>مشکلی پیش آمد</h1><p>داده‌هایت سر جایش است. صفحه را دوباره بارگذاری کن.</p><button type="button" className="button button--primary" onClick={retry}>تلاش دوباره</button></section></main>;
}
