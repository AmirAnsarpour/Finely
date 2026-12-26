import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import { Icon, type IconName } from "@/components/icons";

const features: [IconName, string, string][] = [
  ["wallet", "ماندهٔ واقعی هر حساب", "کارت، کیف پول و نقدی جدا از هم؛ انتقال بین حساب‌ها هم درآمد یا هزینه حساب نمی‌شود."],
  ["chart", "بفهم پول کجا رفت", "هزینهٔ هر دسته، مقایسه با ماه قبل و روند دوازده‌ماهه با تقویم شمسی."],
  ["budget", "سقف بگذار", "برای دسته‌های پرخرج بودجه تعیین کن و باقی‌مانده‌اش را هر روز ببین."],
  ["calendar", "اقساط یادت می‌ماند", "سررسید بعدی، قسط‌های پرداخت‌شده و کل بدهی مانده در یک صفحه."],
  ["target", "برای هدف پس‌انداز کن", "مبلغ و مهلت را بنویس و با هر واریز نزدیک‌تر شدنت را ببین."],
  ["trend", "طلا، ارز و رمزارز", "خرید و فروش‌ها را ثبت کن و سود و زیان امروز را ببین."],
];
const rows: [string, string, string, string, string][] = [["خرید هفتگی", "خرید روزانه", "−۴۵۰٬۰۰۰", "#f2a600", "up"], ["حقوق مهر", "حقوق", "+۳۸٬۴۰۰٬۰۰۰", "#008a17", "down"], ["تاکسی", "حمل‌ونقل", "−۸۵٬۰۰۰", "#257de0", "up"]];

export default function Home() {
  return <div className="landing">
    <header className="landing__nav"><Link href="/"><BrandLogo /></Link><nav aria-label="ناوبری اصلی"><a href="#features">امکانات</a><a href="#privacy">حریم خصوصی</a></nav><div><Link className="button button--ghost" href="/login">ورود</Link><Link className="button button--primary" href="/signup">شروع رایگان</Link></div></header>
    <main>
      <section className="landing__hero">
        <div><h1>پولت را<br />واضح ببین.</h1><p>درآمد، هزینه، بودجه و قسط‌هایت در یک جای آرام؛ با تومان و تقویم شمسی.</p><div className="landing__actions"><Link className="button button--primary button--large" href="/signup">ساخت حساب رایگان</Link><Link className="button button--soft button--large" href="/login">حساب دارم</Link></div></div>
        <div className="landing__preview" role="img" aria-label="نمونه‌ای از نمای کلی Finely با داده‌های فرضی"><div aria-hidden>
          <div className="hero-card"><div><span>موجودی کل</span><strong>۲۴٬۸۵۰٬۰۰۰ <small>تومان</small></strong></div><dl><div><dt>درآمد</dt><dd>۳۸٫۴ میلیون</dd></div><div><dt>هزینه</dt><dd>۱۳٫۵ میلیون</dd></div></dl></div>
          <div className="card card--list">{rows.map(([title, category, amount, color, icon]) => <div className="row" key={title}><span className="badge" style={{ "--badge": color } as React.CSSProperties}><Icon name={icon as IconName} size={18} /></span><span className="row__text"><strong>{title}</strong><small>{category}</small></span><b className={icon === "down" ? "is-positive" : ""}><bdi dir="ltr">{amount}</bdi></b></div>)}</div>
          <div className="card meters"><div><span><strong>خوراک و رستوران</strong><small>۳٫۲ از ۵ میلیون</small></span><div className="progress"><span style={{ width: "64%" }} /></div></div></div>
        </div></div>
      </section>
      <section id="features" className="landing__section"><h2>هر چیزی که برای مدیریت پولت لازم داری</h2><div className="landing__features">{features.map(([icon, title, text]) => <article className="card" key={title}><span className="empty__icon"><Icon name={icon} size={22} /></span><h3>{title}</h3><p>{text}</p></article>)}</div></section>
      <section id="privacy" className="landing__section"><div className="card landing__privacy"><span className="empty__icon"><Icon name="lock" size={24} /></span><div><h2>دادهٔ مالی‌ات فقط برای توست</h2><p>پایگاه داده در هر درخواست بررسی می‌کند که هر ردیف متعلق به خودت باشد. دستگاه‌های متصل را هم می‌بینی و از هر کدام که خواستی خارج می‌شوی.</p></div><Link className="button button--primary button--large" href="/signup">شروع کن</Link></div></section>
    </main>
    <footer className="landing__footer"><BrandLogo /><span>© Finely · <a href="https://ansarpour.me">ansarpour.me</a></span></footer>
  </div>;
}
