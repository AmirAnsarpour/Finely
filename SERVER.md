# Finely روی سرور خودت

این فایل می‌گوید Finely روی سرور خودت و کنار Postgres خودت چطور بالا می‌آید، چه چیزی در دیتابیس ساخته می‌شود و بعدش چطور نگهش داری. فایل‌های اجرا در `apps/web/deploy` هستند.

## چه چیزهایی بالا می‌آید

```text
مرورگر یا اپ اندروید
        │ https
     gateway ── گواهی https و تقسیم درخواست‌ها
        ├── /auth/v1  → auth   ورود، رمز، ایمیل       ─┐
        ├── /rest/v1  → rest   خواندن و نوشتن داده     ├─→ Postgres خودت
        └── بقیه      → web    خود سایت               ─┘
                       reminders  هر روز ساعت ۹، یادآورها
```

همه با یک دستور بالا می‌آیند. چیزی از سرویس Supabase لازم نیست؛ فقط دو برنامهٔ متن‌باز آن (ورود و API) روی سرور خودت اجرا می‌شوند. روی کامپیوتر آزمایشی، همه با هم در حالت بیکار حدود ۲۰۰ مگابایت حافظه گرفتند.

## چه لازم داری

- Docker با Compose
- Postgres نسخهٔ ۱۵ یا بالاتر (روی ۱۶ و ۱۸ امتحان شده)، با یک کاربر superuser. فقط دو قدم نصب از آن استفاده می‌کنند، نه خود سایت.
- یک دامنه که به IP سرور اشاره کند. بدون https، ثبت آفلاین، اثر انگشت و اعلان کار نمی‌کنند.

## نصب

```bash
git clone <مخزن> finely && cd finely/apps/web/deploy

# کلیدها و رمزها را می‌سازد و در .env می‌نویسد. اگر Node روی سرور نیست:
#   docker run --rm -v "$PWD":/d node:24-alpine node /d/new-env.mjs finely.example.ir
node new-env.mjs finely.example.ir

nano .env                       # DB_ADMIN_PASSWORD و اگر لازم بود DB_HOST
docker compose up -d --build
docker compose logs roles schema   # آخرش باید بنویسد: The schema is up to date.
```

بعد `https://finely.example.ir` را باز کن و حساب خودت را بساز. اگر سایت فقط برای خودت است، بعدش `DISABLE_SIGNUP=true` بگذار و دوباره `docker compose up -d` بزن.

### اگر Postgres وصل نشد

- **مستقیم روی همین سرور نصب است:** `DB_HOST=host.docker.internal` بماند. در `postgresql.conf` مقدار `listen_addresses` باید آدرس Docker (معمولاً `172.17.0.1`) را هم داشته باشد و در `pg_hba.conf` این خط باشد:
  `host all all 172.16.0.0/12 scram-sha-256`
- **در یک کانتینر دیگر است:** پورتش را روی `172.17.0.1` باز کن و همین `DB_HOST` را نگه دار.
- پورت Postgres را روی اینترنت باز نکن.

### اگر nginx یا سایت دیگری پورت ۸۰ و ۴۴۳ را دارد

`.env` را با `node new-env.mjs finely.example.ir --behind-proxy` بساز. آن‌وقت Finely فقط روی `127.0.0.1:8088` گوش می‌دهد و گواهی https با nginx است:

```nginx
location / {
    proxy_pass http://127.0.0.1:8088;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    client_max_body_size 5m;
}
```

### اگر سرور به Docker Hub دسترسی ندارد

روی کامپیوتری که دسترسی دارد، با همان `.env` بساز و بفرست:

```bash
export DOCKER_DEFAULT_PLATFORM=linux/amd64     # اگر سرور ARM نیست ولی این کامپیوتر هست، مثل مک
docker compose pull --ignore-buildable && docker compose build web
docker save finely-web supabase/gotrue:v2.200.0 postgrest/postgrest:v18.0 caddy:2.11-alpine postgres:17-alpine | gzip > finely.tgz
# روی سرور
docker load < finely.tgz && docker compose up -d --no-build
```

## دیتابیس

پیش‌فرض، یک دیتابیس جدا به اسم `finely` در همان Postgres ساخته می‌شود. اگر می‌خواهی داخل یک دیتابیس موجود باشد، `DB_NAME` را اسم همان بگذار. فقط اگر آن دیتابیس از قبل اسکیمایی به اسم `auth` داشته باشد، نصب پیش از هر تغییری می‌ایستد.

دو اسکیما ساخته می‌شود و به چیز دیگری دست نمی‌خورد:

| اسکیما | چه چیزی در آن است | چه کسی می‌سازد |
|---|---|---|
| `auth` | کاربرها، رمزها (هش‌شده) و نشست‌ها | سرویس ورود، خودش |
| `finely` | همهٔ داده‌های برنامه | فایل‌های `apps/web/supabase/migrations`، به ترتیب |

### جدول‌های `finely`

| موضوع | جدول‌ها |
|---|---|
| کاربر | `profiles` نام · `avatars` عکس · `user_settings` تم، تقویم، چیدمان |
| پول | `accounts` حساب‌ها · `categories` دسته و زیردسته · `transactions` تراکنش‌ها · `budgets` بودجه · `recurring_transactions` تکرارشونده‌ها |
| تعهد | `installments` و `installment_payments` قسط · `cheques` چک · `people` و `person_entries` طلب و بدهی |
| هدف و سرمایه | `goals` و `goal_contributions` · `investments` و `investment_transactions` |
| مشترک | `spaces`، `space_members`، `space_invites`، `space_expenses` |
| پیامک بانک | `inbox` منتظر تأیید · `inbox_keys` هش کلید گوشی |
| دستگاه‌ها | `user_sessions` · `revoked_device_sessions` · `push_subscriptions` |
| خود سرور | `rate_limits` · `write_usage` · `error_log` · `speed_log` · `last_prices` |

قاعده‌ها:
- مبلغ همیشه **ریال** و عدد صحیح است. تاریخ میلادی ذخیره و شمسی نمایش داده می‌شود.
- شناسه‌ها `uuid` هستند. هر ردیف `user_id` دارد و با حذف کاربر پاک می‌شود. فقط خرج‌های فضای مشترک برای بقیهٔ اعضا می‌ماند.
- روی همهٔ جدول‌ها Row Level Security روشن است: خود Postgres نمی‌گذارد کسی ردیف دیگری را ببیند.
- جدول را دستی عوض نکن. هر تغییر یک فایل تازه در `migrations` است و هر فایل یک بار اجرا می‌شود. فهرست اجراشده‌ها در `auth.finely_migrations` است.

### نقش‌ها

| نقش | کارش | ورود |
|---|---|---|
| `finely_owner` | صاحب جدول‌ها و تابع‌ها | ندارد |
| `finely_auth` | سرویس ورود، فقط اسکیمای `auth` | با رمز ساخته‌شده |
| `finely_rest` | سرویس داده؛ به جای کاربر واردشده کار می‌کند | با رمز ساخته‌شده |
| `anon`، `authenticated`، `service_role` | مهمان، کاربر واردشده، خود سایت | ندارند |

نقش‌ها در Postgres بین همهٔ دیتابیس‌های همان سرور مشترک‌اند. اگر آنجا از قبل یک Supabase شخصی داری، Finely را روی Postgres جدا نصب کن.

## ایمیل

تا وقتی بخش ۳ در `.env` خالی است، حساب تازه بدون تأیید ایمیل باز می‌شود و **«رمزم را فراموش کرده‌ام» ایمیلی نمی‌فرستد**. بعد از پر کردن SMTP، مقدار `MAIL_AUTOCONFIRM=false` را بگذار و `docker compose up -d` بزن. متن ایمیل‌ها در `apps/web/public/mail` است.

## کارهای بعدی

```bash
# نسخهٔ تازه (تغییر دیتابیس هم خودش اجرا می‌شود)
git pull && docker compose up -d --build

# پشتیبان؛ در crontab هر شب، و یک نسخه هم بیرون از سرور
pg_dump -Fc -U postgres finely > finely-$(date +%F).dump

# حال سرور
curl https://finely.example.ir/api/health      # 200 یعنی خوب، 503 یعنی دیتابیس جواب نمی‌دهد
docker compose ps
docker compose logs --tail 50 web auth rest
```

از `.env` هم یک نسخه جای امن نگه دار. اگر گم شود، همه باید دوباره وارد شوند و دستگاه‌ها دوباره به اعلان و پیامک وصل شوند.

برای دیدن صفحهٔ خطاها و سرعت، وارد سایت شو، `/app/health` را باز کن، شناسه‌ای را که نشان می‌دهد در `ADMIN_USER_IDS` بگذار و `docker compose up -d` بزن.

## اپ اندروید

بعد از بالا آمدن سایت، اپ با همین آدرس ساخته می‌شود:

```bash
cd apps/android && ./gradlew assembleRelease -Pfinely.site=https://finely.example.ir
```

ساخت کلید امضا و بقیهٔ مراحل در `apps/android/README.md` است.
