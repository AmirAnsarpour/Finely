import Link from "next/link";

export function PanelPage({ eyebrow, title, description, action, children }: { eyebrow: string; title: string; description: string; action?: string; children?: React.ReactNode }) {
  return <section className="panel-page"><header className="panel-header"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p>{description}</p></div>{action && <button className="button">{action}</button>}</header>{children ?? <div className="empty-state panel-section"><h2>از اینجا شروع کن.</h2><p>این بخش آماده است و بعد از اجرای schema، داده‌های واقعی‌ات را نشان می‌دهد.</p><Link href="/app">بازگشت به نمای کلی</Link></div>}</section>;
}
