# Supabase conventions for Finely

> هدف: وقتی یک حساب Supabase میزبان چند محصول است، Finely در dashboard، logها، migrationها و محیط deploy بلافاصله قابل‌شناسایی باشد.

## پیکربندی فعال: project مشترک AmirPersonal، schema ایزولهٔ Finely

Finely فعلاً در Supabase project مشترک **`AmirPersonal`** اجرا می‌شود. برای اینکه هیچ محصول دیگری در این project آسیب نبیند، تمام دیتابیس Finely فقط در schema مستقل **`finely`** قرار می‌گیرد.

| محدوده | نام | کاربرد |
| --- | --- |
| Supabase project | `AmirPersonal` | میزبان مشترک |
| Postgres schema | `finely` | تمام جدول‌ها، viewها و functionهای Finely |

نام محصول در repository و logها همیشه `finely` است؛ schema دیتابیس هم همیشه `finely` است.

این مرزبندی باعث می‌شود حتی اگر AmirPersonal میزبان چند محصول باشد، objectهای Finely به‌سرعت پیدا شوند و migrationهای آن به هیچ schema دیگری دست نزنند.

## قواعد اجباری برای project مشترک

- یک schema اختصاصی به نام `finely` می‌سازیم؛ جدول Finely وارد `public` مشترک نمی‌شود.
- schema `finely` فقط پس از تنظیم صریح Data API، grantها و RLS در معرض API قرار می‌گیرد.
- تمام objectها نام `finely_*` می‌گیرند: function، storage bucket، cron job و Edge Function.
- هیچ migration مربوط به Finely نباید object یک محصول دیگر را تغییر دهد.

> هر migration Finely باید با `search_path` کنترل‌شده اجرا شود و هیچ `DROP`، `ALTER` یا `GRANT`ی بیرون از schemaهای `finely` و `auth` نداشته باشد.

## نام‌گذاری در repository

```text
supabase/
├─ migrations/
│  └─ <timestamp>_finely_<description>.sql
├─ functions/
│  └─ finely-<purpose>/
└─ seed.sql
```

- نام migration با Supabase CLI ساخته می‌شود، سپس description با `finely_` آغاز می‌شود؛ timestamp را دستی نمی‌سازیم.
- نمونه: `supabase migration new finely_initial_schema`
- Edge Function: `finely-monthly-insights`، `finely-export-data`
- Storage bucket: `finely-user-exports`، `finely-attachments`
- cron job: `finely_monthly_rollup`
- database function: `finely_recalculate_account_balance`

## نام‌گذاری داده و logها

- جدول‌های یک پروژهٔ اختصاصی، نام‌های واضح بدون prefix دارند: `transactions`، `accounts`، `categories`.
- برای objectهای مشترک یا operational همیشه prefix `finely_` استفاده می‌شود.
- هر log سمت سرور این فیلدها را دارد:

```ts
{
  service: 'finely',
  environment: process.env.VERCEL_ENV ?? 'local',
  feature: 'transactions',
  requestId: '...'
}
```

- خطاها در ابزار مانیتورینگ با `service=finely`، `environment` و `feature` tag می‌خورند.
- برای issueها این قالب استفاده می‌شود: `[finely][production][transactions] توضیح کوتاه`.

## متغیرهای محیطی

فقط نام متغیرها در repository ثبت می‌شوند؛ مقدار واقعی هرگز commit نمی‌شود.

```dotenv
# Browser-safe: فقط URL و publishable key
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=

# Server-only: فقط برای عملیات admin بسیار محدود
SUPABASE_SECRET_KEY=

# Identifies this product in logs and diagnostics
FINELY_APP_ID=finely
```

قواعد:

- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` می‌تواند به مرورگر برسد؛ RLS امنیت داده را اعمال می‌کند.
- `SUPABASE_SECRET_KEY` فقط در سرور/secret manager می‌ماند و هرگز `NEXT_PUBLIC_` نمی‌گیرد.
- `.env.local` و همهٔ فایل‌های env محلی در `.gitignore` هستند؛ تنها `.env.example` بدون مقدار commit می‌شود.
- در Vercel یا هر میزبان دیگر، متغیرها فقط برای deployهای Finely وارد می‌شوند.
- هرگز key را در issue، log، screenshot، commit یا Markdown documentation وارد نمی‌کنیم.

## چک‌لیست اتصال یک محیط

- [ ] نام Supabase project برابر `AmirPersonal` است.
- [ ] schema `finely` تنها محل objectهای محصول Finely است.
- [ ] URL و publishable key همین project وارد شده‌اند.
- [ ] secret key فقط در secret manager سرور قرار دارد.
- [ ] RLS برای همهٔ جدول‌های قابل‌دسترسی فعال است.
- [ ] migration ابتدا روی local و staging اجرا و بررسی شده است.
- [ ] logها `service` و `environment` مشخص دارند.
- [ ] backup و owner محیط production مشخص است.

## پاسخ به incident یا bug

برای جلوگیری از تغییر اشتباه در project دیگر، همیشه به این ترتیب عمل می‌کنیم:

1. نام Supabase project (`AmirPersonal`) و schema (`finely`) را از deploy/log مشخص کن.
2. project ref و branch درست را تأیید کن.
3. migration و RLS policy مرتبط با feature را پیدا کن.
4. مشکل را اول روی local یا staging بازتولید کن.
5. تغییر را با migration review و تست isolation کاربران منتشر کن.

## نکتهٔ امنیتی

کلید secret نباید با تیم، چت، repository یا client bundle به اشتراک گذاشته شود. اگر یک کلید secret در جایی خارج از secret manager ظاهر شود، آن را rotate کرده و مقدار جدید را فقط در تنظیمات امن محیط وارد می‌کنیم.
