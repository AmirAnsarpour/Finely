import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";

const features = [
  ["01", "همه‌چیز در یک نگاه", "مانده، جریان نقدی و مهم‌ترین تغییرات ماه را در یک نمای آرام و دقیق ببین."],
  ["02", "هر تراکنش، سر جای خودش", "حساب‌ها، دسته‌بندی‌ها و انتقال‌های خودت را بدون پیچیدگی مدیریت کن."],
  ["03", "برای چیزی که پیش روست", "بودجه، هدف‌های پس‌انداز و گزارش‌های روشن برای تصمیم‌های بهتر."],
];

export default function Home() {
  return (
    <main>
      <nav className="site-nav" aria-label="ناوبری اصلی">
        <Link className="wordmark" href="/"><BrandLogo /></Link>
        <div className="site-nav__links">
          <a href="#product">محصول</a>
          <a href="#privacy">حریم خصوصی</a>
        </div>
        <Link className="button button--small" href="/login">ورود</Link>
      </nav>

      <section className="hero section" aria-labelledby="hero-title">
        <p className="eyebrow">PERSONAL FINANCE, MADE QUIET</p>
        <h1 id="hero-title">پولِ خودت را<br />واضح ببین.</h1>
        <div className="hero__footer">
          <p>Finely فضای ساده‌ای برای دیدن، فهمیدن و ساختنِ آیندهٔ مالی توست.</p>
          <Link className="button" href="/login">شروع رایگان</Link>
        </div>
      </section>

      <section id="product" className="section section--lined product-intro" aria-labelledby="product-title">
        <p className="eyebrow">THE ESSENTIAL VIEW</p>
        <div className="split-heading">
          <h2 id="product-title">کمتر شلوغی.<br />تصمیم‌های بهتر.</h2>
          <p>داده‌های مالی نباید پر از اعلان، رنگ و تصمیم‌های کوچک باشند. Finely فقط چیزی را نشان می‌دهد که برای امروزت اهمیت دارد.</p>
        </div>

        <div className="ledger-preview" aria-label="نمونه‌ای از نمای مالی Finely">
          <div className="ledger-preview__topline"><span>نمای این ماه</span><span>آبان ۱۴۰۵</span></div>
          <div className="ledger-preview__balance"><span>ماندهٔ در دسترس</span><strong>۲۴٬۸۵۰٬۰۰۰ <small>تومان</small></strong></div>
          <div className="ledger-preview__rows">
            <div><span>درآمد</span><b className="positive">+۳۸٬۴۰۰٬۰۰۰</b></div>
            <div><span>هزینه</span><b className="negative">−۱۳٬۵۵۰٬۰۰۰</b></div>
            <div><span>نرخ پس‌انداز</span><b>۶۴٪</b></div>
          </div>
        </div>
      </section>

      <section className="features section section--lined" aria-label="قابلیت‌ها">
        {features.map(([number, title, description]) => (
          <article className="feature" key={number}>
            <span className="feature__number">{number}</span>
            <h3>{title}</h3>
            <p>{description}</p>
          </article>
        ))}
      </section>

      <section id="privacy" className="privacy section section--lined" aria-labelledby="privacy-title">
        <p className="eyebrow">PRIVATE BY DESIGN</p>
        <h2 id="privacy-title">دادهٔ مالی،<br />فقط برای تو.</h2>
        <p>هر حساب، تراکنش و انتخاب تو با ورود امن و سیاست‌های دسترسی اختصاصی محافظت می‌شود. هیچ‌کس جز تو به داده‌های خودت دسترسی ندارد.</p>
      </section>

      <section className="closing section section--lined" aria-labelledby="closing-title">
        <p className="eyebrow">START WITH CLARITY</p>
        <h2 id="closing-title">رابطهٔ بهتری با پولت بساز.</h2>
        <Link className="button" href="/login">شروع رایگان</Link>
      </section>

      <footer className="site-footer section section--lined">
        <Link className="wordmark" href="/"><BrandLogo /></Link>
        <div><p>برای یک زندگی مالی آگاهانه‌تر.</p><p className="muted"><a href="https://ansarpour.me">ansarpour.me</a> · © Finely</p></div>
        <div className="site-footer__links"><Link href="/login">ورود</Link><Link href="/signup">ساخت حساب</Link></div>
      </footer>
    </main>
  );
}
