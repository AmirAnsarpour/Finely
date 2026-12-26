# نقشهٔ انتقال Finely از Electron به وب

> وضعیت: مصوب برای شروع  
> تکنولوژی اصلی: **Next.js + TypeScript + Supabase + Bun**

مرجع طراحی: [`FINELY_DESIGN_SYSTEM.md`](./FINELY_DESIGN_SYSTEM.md)

قرارداد محیط و نام‌گذاری Supabase: [`SUPABASE_PROJECT_CONVENTIONS.md`](./SUPABASE_PROJECT_CONVENTIONS.md)

## هدف

تبدیل Finely از یک اپ دسکتاپ Electron با فایل‌های JSON محلی به یک محصول وب چندکاربره، با لندینگ در دامنهٔ اصلی و پنل محافظت‌شده در مسیر `/app`.

این انتقال باید داده‌های نسخهٔ فعلی را قابل‌انتقال نگه دارد، اما کد Electron را تا زمانی که نسخهٔ وب به قابلیت‌های اصلی برسد، حذف نکند.

## تصمیم‌های قطعی

| موضوع | تصمیم |
| --- | --- |
| Package manager و runtime | Bun |
| Frontend و BFF | Next.js با App Router و TypeScript |
| دیتابیس، Auth و فایل‌ها | Supabase |
| آدرس عمومی | `finely.app` |
| پنل کاربر | `finely.app/app` |
| بک‌اند مستقل | فعلاً نداریم؛ Route Handlers و Server Actions در Next.js کافی‌اند |
| نسخهٔ دسکتاپ | در دورهٔ انتقال نگه داشته می‌شود؛ بعد از رسیدن وب به parity بازنشسته می‌شود |

## معماری هدف

```text
finely.app
├─ /                         Landing
├─ /features                 معرفی قابلیت‌ها
├─ /pricing                  قیمت‌گذاری (وقتی آماده شد)
├─ /login                    ورود
├─ /signup                   ثبت‌نام
└─ /app                      پنل محافظت‌شده
   ├─ /dashboard
   ├─ /transactions
   ├─ /accounts
   ├─ /categories
   ├─ /budgets
   ├─ /reports
   ├─ /goals
   ├─ /installments
   ├─ /investments
   └─ /settings

Next.js
├─ رابط کاربری، SSR و routing
├─ Server Actions و Route Handlers
├─ اعتبارسنجی و منطق سبک محصول
└─ client/serverهای Supabase

Supabase
├─ Auth
├─ PostgreSQL
├─ Row Level Security (RLS)
├─ Storage (در صورت نیاز)
└─ Realtime (فقط در صورت نیاز واقعی)
```

## اصول داده و امنیت

- همهٔ داده‌های مالی متعلق به یک کاربر هستند و در همهٔ جدول‌ها `user_id` داریم.
- روی هر جدولِ exposed، RLS فعال می‌شود و policyها با `auth.uid()` مالکیت ردیف را بررسی می‌کنند.
- کلید `service_role` یا هر کلید secret هرگز در کد مرورگر یا متغیر `NEXT_PUBLIC_*` قرار نمی‌گیرد.
- مبلغ‌ها به‌صورت عدد صحیح در کوچک‌ترین واحد پول منتخب ذخیره می‌شوند؛ از `float` برای پول استفاده نمی‌کنیم.
- تاریخ‌ها در فرمت استاندارد ذخیره می‌شوند؛ انتخاب میلادی یا جلالی صرفاً تنظیم نمایش است.
- schema فقط از طریق migrationهای version-controlled تغییر می‌کند.
- قبل از انتشار هر migration، RLS، policyها و migration rollback/backup بررسی می‌شوند.

## مدل اولیهٔ دیتابیس

| جدول | هدف |
| --- | --- |
| `profiles` | اطلاعات پایهٔ کاربر |
| `user_settings` | ارز، locale، تقویم، هفته، تم و تنظیمات محصول |
| `accounts` | کارت، بانک، کیف پول و حساب نقدی |
| `categories` | دسته‌بندی درآمد/هزینه و بودجه |
| `transactions` | درآمد، هزینه و انتقال بین حساب‌ها |
| `goals` | اهداف پس‌انداز |
| `goal_contributions` | تراکنش‌های واریز به هدف |
| `installments` | قرارداد قسط یا بدهی |
| `installment_payments` | پرداخت‌های هر قسط |
| `investments` | دارایی‌های سرمایه‌گذاری |
| `investment_transactions` | خرید و فروش دارایی |

## فازهای اجرا

### فاز 0 — آماده‌سازی و قرارداد محصول

- [x] ایجاد ساختار Next.js با Bun (`apps/web`).
- [x] تعریف متغیرهای محیطی و `.env.example` بدون secret.
- [x] راه‌اندازی Supabase CLI و migration اولیهٔ local.
- [ ] اتصال Supabase project مشترک `AmirPersonal` با schema ایزولهٔ `finely` طبق قرارداد Supabase.
- [ ] انتخاب زبان پیش‌فرض محصول و سیاست RTL/LTR.
- [x] تهیهٔ design brief برای Landing و پنل (`FINELY_DESIGN_SYSTEM.md`).
- [ ] تعیین نام دامنه و محیط‌های `local`، `staging` و `production`.

**خروجی:** یک پروژهٔ قابل اجرا با `bun run dev` و یک Supabase project متصل.

### فاز 1 — Design system و Landing

- [ ] تعریف typography فارسی و انگلیسی، رنگ‌ها، spacing و dark/light mode.
- [ ] ساخت کامپوننت‌های پایه: Button، Input، Select، Modal، Card، Empty state و Toast.
- [x] ساخت نسخهٔ اولیهٔ Landing در `/` شامل Hero، ارزش محصول، قابلیت‌ها، امنیت و footer.
- [ ] ساخت صفحات `/login` و `/signup`.
- [ ] پیاده‌سازی responsive layout و SEO پایه.

**خروجی:** یک سایت معرفی حرفه‌ای که کاربر بتواند از آن وارد یا ثبت‌نام کند.

### فاز 2 — Auth، schema و امنیت Supabase

- [ ] اتصال Supabase Auth به Next.js با session مبتنی بر cookie.
- [x] ایجاد migration اولیهٔ schema `finely` در repository (در انتظار اعمال روی AmirPersonal).
- [ ] فعال‌کردن RLS برای همهٔ جدول‌های `public` و نوشتن policyهای مالکیت.
- [ ] ساخت trigger یا flow امن برای ایجاد `profiles` هنگام ثبت‌نام.
- [ ] تست isolation: کاربر A نباید هیچ داده‌ای از کاربر B بخواند یا تغییر دهد.

**خروجی:** کاربر واردشده دارای workspace خالی و کاملاً ایزوله است.

### فاز 3 — MVP پنل مالی

ترتیب پیاده‌سازی:

1. [ ] `/app` و dashboard: مانده، درآمد و هزینهٔ ماه جاری.
2. [ ] `/app/accounts`: ساخت و ویرایش حساب‌ها و ماندهٔ هر حساب.
3. [ ] `/app/categories`: ساخت و ویرایش دسته‌بندی‌های درآمد و هزینه.
4. [ ] `/app/transactions`: ثبت، ویرایش، حذف، جست‌وجو و فیلتر تراکنش‌ها.
5. [ ] انتقال بین دو حساب، بدون اثرگذاری مصنوعی بر درآمد یا هزینه.
6. [ ] `/app/settings`: ارز، locale، تقویم، شروع هفته و تم.

**خروجی:** کاربر بتواند تمام مدیریت مالی روزمره را در وب انجام دهد.

### فاز 4 — بودجه و گزارش

- [ ] بودجهٔ ماهانه برای دسته‌بندی‌ها.
- [ ] rollover بودجه و هشدار نزدیک‌شدن به سقف.
- [ ] گزارش ماهانه، نمودار درآمد/هزینه و سهم دسته‌بندی‌ها.
- [ ] Export تراکنش‌ها به CSV و داده‌های کاربر به JSON.

**خروجی:** داشبورد و گزارش‌های کاربردی جایگزین نسخهٔ Electron می‌شوند.

### فاز 5 — برنامه‌ریزی مالی و قابلیت‌های پیشرفته

- [ ] اهداف پس‌انداز و contributionها.
- [ ] اقساط، سررسید و یادآوری.
- [ ] سرمایه‌گذاری، قیمت‌گذاری و P&L.
- [ ] AI Insights با محدودیت مصرف، رضایت کاربر و عدم ارسال دادهٔ حساس غیرضروری.
- [ ] Web Push یا ایمیل برای اعلان‌های مهم، در صورت نیاز محصول.

### فاز 6 — مهاجرت و انتشار

- [ ] ساخت Import wizard برای backup یا JSONهای نسخهٔ Electron.
- [ ] validate، preview و گزارش خطا پیش از ورود داده.
- [ ] ورود داده در یک جریان قابل rollback و idempotent.
- [ ] تست عملکرد، accessibility، RLS و مسیرهای حیاتی کاربر.
- [ ] راه‌اندازی staging، production، backup و monitoring.
- [ ] انتشار عمومی و برنامهٔ بازنشست‌کردن Electron.

## محدودهٔ MVP

MVP فقط شامل موارد زیر است:

- Auth
- داشبورد پایه
- حساب‌ها
- دسته‌بندی‌ها
- تراکنش‌ها و انتقال بین حساب‌ها
- تنظیمات اصلی
- Landing

مواردی مثل بودجهٔ پیشرفته، اقساط، سرمایه‌گذاری، AI و اعلان‌ها بعد از رسیدن MVP به کیفیت مناسب ساخته می‌شوند.

## انتقال داده از Electron

- داده‌های فعلی در JSON باقی می‌مانند و در نسخهٔ Electron دست‌نخورده‌اند.
- نسخهٔ وب import خودکار و بی‌اطلاع انجام نمی‌دهد.
- کاربر فایل backup یا JSON را انتخاب می‌کند.
- سیستم داده را validate می‌کند، تعداد رکوردها را نشان می‌دهد و سپس با تأیید کاربر وارد می‌کند.
- import باید از تکراری‌شدن داده جلوگیری کند و برای هر خطا گزارش قابل‌فهم بدهد.

## معیار آماده‌بودن برای انتشار MVP

- [ ] کاربر می‌تواند ثبت‌نام، ورود و خروج امن داشته باشد.
- [ ] کاربر فقط داده‌های خودش را می‌بیند و تغییر می‌دهد.
- [ ] تراکنش، حساب و دسته‌بندی بدون خطای محاسباتی کار می‌کنند.
- [ ] پنل در موبایل و دسکتاپ responsive است.
- [ ] Landing، صفحات Auth و `/app` روی دامنهٔ اصلی کار می‌کنند.
- [ ] مسیرهای اصلی با تست دستی و حداقل تست‌های خودکار پوشش داده شده‌اند.
- [ ] backup و monitoring اولیه برای production فعال است.

## دستورهای استاندارد Bun

```bash
bun install
bun run dev
bun run build
bun run start
bun run lint
bun run test
```

> دستورهای نهایی پس از scaffold پروژه و تعریف scriptهای واقعی در `package.json` تثبیت می‌شوند.
