import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Icon, type IconName } from "@/components/icons";

const features: [IconName, string, string][] = [
  ["check", "جا ماندی؟ از نو شروع نکن", "یک هفته چیزی ننوشتی؟ آخرین پیامک بانک را بچسبان. اختلاف یک‌جا ثبت می‌شود و عددت دوباره درست است."],
  ["cart", "قبل از خرید بپرس", "قیمت را بنویس تا ببینی بعدش تا سر حقوق روزی چقدر می‌ماند، یا از چه روزی جا می‌شود."],
  ["upload", "با داده‌های قبلی‌ات بیا", "خروجی اکسل اپ قبلی یا بانکت را بده؛ ستون‌ها را پیدا می‌کنیم و قبل از ذخیره نشانت می‌دهیم."],
  ["chart", "بفهم پول کجا رفت", "یک خرید را بین چند دسته تقسیم کن؛ هزینهٔ هر دسته و زیردسته، بودجه و مقایسه با ماه قبل، با تقویم شمسی."],
  ["calendar", "قسط و چک یادت می‌ماند", "پولشان از عدد امروز کنار می‌رود و قبل از سررسید خبرت می‌کنیم."],
  ["trend", "طلا، ارز و رمزارز", "خرید و فروش‌ها را ثبت کن و سود و زیان امروز را ببین."],
];
const rows: [string, string, string, string, string][] = [["خرید هفتگی", "خرید روزانه", "−۴۵۰٬۰۰۰", "#f2a600", "cart"], ["حقوق مهر", "حقوق", "+۳۸٬۴۰۰٬۰۰۰", "#008a17", "briefcase"], ["تاکسی", "حمل‌ونقل", "−۸۵٬۰۰۰", "#257de0", "car"]];

export default function Home() {
  return <div className="landing">
    <header className="landing__nav"><Link href="/"><BrandLogo /></Link><nav aria-label="ناوبری اصلی"><a href="#features">امکانات</a><a href="#privacy">حریم خصوصی</a></nav><div><ThemeToggle /><Link className="button button--ghost" href="/login">ورود</Link><Link className="button button--primary" href="/signup">شروع رایگان</Link></div></header>
    <main>
      <section className="landing__hero">
        <div><h1>امروز چقدر<br />می‌توانی خرج کنی؟</h1><p>قسط و بدهی را کنار می‌گذاریم و پولت را تا روز حقوق تقسیم می‌کنیم. هر روز یک عدد می‌بینی؛ لازم هم نیست هر خرج را بنویسی.</p><div className="landing__actions"><Link className="button button--primary button--large" href="/signup">ساخت حساب رایگان</Link><Link className="button button--soft button--large" href="/login">حساب دارم</Link></div></div>
        <div className="landing__preview" role="img" aria-label="نمونه‌ای از نمای کلی Finely با داده‌های فرضی"><div aria-hidden>
          <div className="hero-card"><div><span>امروز هنوز می‌توانی خرج کنی</span><strong>۶۲۰٬۰۰۰ <small>تومان</small></strong></div><dl><div><dt>موجودی کل</dt><dd>۲۴٫۸ میلیون</dd></div><div><dt>کنار رفته برای قسط</dt><dd>۱۲ میلیون</dd></div></dl></div>
          <div className="card card--list">{rows.map(([title, category, amount, color, icon]) => <div className="row" key={title}><span className="badge" style={{ "--badge": color } as React.CSSProperties}><Icon name={icon as IconName} size={20} /></span><span className="row__text"><strong>{title}</strong><small>{category}</small></span><b className={amount.startsWith("+") ? "is-positive" : ""}><bdi dir="ltr">{amount}</bdi></b></div>)}</div>
          <div className="card meters"><div><span><strong>خوراک و رستوران</strong><small>۳٫۲ از ۵ میلیون</small></span><div className="progress"><span style={{ width: "64%" }} /></div></div></div>
        </div></div>
      </section>
      <section id="features" className="landing__section"><h2>برای کسی که حوصلهٔ حسابداری ندارد</h2><div className="landing__features">{features.map(([icon, title, text]) => <article className="card" key={title}><span className="empty__icon"><Icon name={icon} size={22} /></span><h3>{title}</h3><p>{text}</p></article>)}</div></section>
      <section id="privacy" className="landing__section"><div className="card landing__privacy"><span className="empty__icon"><Icon name="lock" size={24} /></span><div><h2>دادهٔ مالی‌ات فقط برای توست</h2><p>پایگاه داده در هر درخواست بررسی می‌کند که هر ردیف متعلق به خودت باشد. دستگاه‌های متصل را هم می‌بینی و از هر کدام که خواستی خارج می‌شوی. <Link href="/privacy">حریم خصوصی به زبان ساده</Link></p></div><Link className="button button--primary button--large" href="/signup">شروع کن</Link></div></section>
    </main>
    <footer className="landing__footer"><BrandLogo /><span><Link href="/privacy">حریم خصوصی</Link> · © Finely · <a href="https://ansarpour.me">ansarpour.me</a></span></footer>
  </div>;
}
