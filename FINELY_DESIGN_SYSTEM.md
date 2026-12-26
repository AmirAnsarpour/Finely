# Finely — Design Direction

> وضعیت: مرجع بصری مصوب  
> منبع الهام: OPX Studio — Dark Gallery Monolith  
> دامنه: Landing و پنل وب Finely

## ایدهٔ اصلی

Finely باید مثل یک **فضای نمایشِ تیره، آرام و بااعتماد** دیده شود: زمینه‌ای تقریباً سیاه، تایپوگرافی سفیدِ بزرگ و دقیق، ساختارهای hairline و بدون تزئین یا رنگ برندِ غالب.

تصویرسازی، نمودار و رنگ‌های داده تنها منبع رنگ در محصول هستند. Landing حس editorial و ماندگار دارد؛ پنل همان زبان را به یک محیط مالی خوانا و سریع تبدیل می‌کند.

## اصل طراحی

> «اقتدار از مقیاس، فاصله و تایپوگرافی می‌آید؛ نه از gradient، shadow یا cardهای پرزرق‌وبرق.»

## توکن‌های رنگ

| نام | مقدار | کاربرد |
| --- | --- | --- |
| `--canvas` | `#020202` | پس‌زمینهٔ اصلی سایت و پنل |
| `--surface` | `#000000` | سطح‌های بسیار ظریف و بخش‌های جداشده |
| `--line` | `#292a2c` | divider، border و اسکلت رابط |
| `--text-primary` | `#ffffff` | عنوان، عدد اصلی، CTA و متن محوری |
| `--text-muted` | `#9b9b9b` | metadata، label و متن کم‌اهمیت |
| `--positive` | تعیین‌شده در فاز UI | فقط برای درآمد/رشد مثبت در داده |
| `--negative` | تعیین‌شده در فاز UI | فقط برای هزینه/افت منفی در داده |

### قواعد رنگ

- هیچ accent color یا gradient برند وارد سیستم نمی‌شود.
- سفید فقط برای اطلاعات و تعامل‌های اولویت‌دار است.
- خاکستری فقط روی زمینهٔ تیره استفاده می‌شود.
- سبز و قرمز صرفاً semantic data colors هستند؛ هرگز رنگ اصلی UI نیستند.
- رنگ categoryها و نمودارها محدود به داده هستند، نه chrome رابط.

## تایپوگرافی

فونت نهایی در فاز طراحی و مجوزدهی انتخاب می‌شود. تا آن زمان:

| نقش | اولویت فونت | وزن | اندازه | line-height |
| --- | --- | --- | --- | --- |
| نمایش بزرگ Landing | display sans با حس neo-grotesque | 400 | `clamp(56px, 9vw, 112px)` | `1` تا `1.07` |
| عنوان صفحه | display sans | 400 | 36–56px | 1.1–1.2 |
| عنوان بخش | display sans | 400 | 26–36px | 1.25–1.4 |
| عدد مالی بزرگ | display sans یا tabular sans | 400 | 36–56px | 1 |
| متن بدنه | Vazirmatn برای فارسی، Inter برای لاتین | 400 | 16–18px | 1.67 |
| label و metadata | Vazirmatn / Inter | 500 | 12–14px | 1.5–1.67 |

### قواعد تایپوگرافی

- headlineهای بزرگ bold نمی‌شوند؛ قدرت آن‌ها از اندازه و فاصله می‌آید.
- اعداد مالی باید از `font-variant-numeric: tabular-nums` استفاده کنند.
- متن فارسی RTL و متن لاتین LTR است؛ هر کامپوننت باید mixed content را درست نمایش دهد.
- در پنل، خوانایی بر نمایش‌گری اولویت دارد؛ body text و tableها از اندازهٔ نمایشی استفاده نمی‌کنند.

## فاصله و layout

| token | مقدار |
| --- | --- |
| فاصلهٔ کوچک | 8px |
| فاصلهٔ کنترل‌ها | 12–16px |
| فاصلهٔ عنصرها | 24–32px |
| فاصلهٔ بخش‌های پنل | 48–80px |
| فاصلهٔ بخش‌های Landing | 100–200px |
| padding افقی Landing | 24px موبایل، 48–96px دسکتاپ |
| radius دکمه | 999px |
| radius card/panel | 0px به‌صورت پیش‌فرض |

### قوانین layout

- Landing edge-to-edge است؛ متن با padding سخاوتمند کنترل می‌شود.
- برای Landing، حداکثر عرض سخت‌گیرانه نداریم مگر برای readability متن بلند.
- پنل می‌تواند `max-width` منطقی داشته باشد تا جدول و فرم‌ها خوانا بمانند.
- مرز بین بخش‌ها با hairline یک‌پیکسلی تعریف می‌شود، نه با shadow یا backgroundهای متفاوت.

## اجزای مشترک

### دکمهٔ اصلی

- پس‌زمینه: transparent
- border: `1px solid #ffffff`
- radius: `999px`
- padding: 8px 16px
- متن: 14px، weight 500، سفید
- hover: inverted سفید/سیاه یا افزایش کنتراست hairline؛ بدون glow و shadow

### دکمهٔ ثانویه و متن‌لینک

- border: `1px solid var(--line)` یا بدون border برای text link
- متن muted و در hover سفید
- icon تنها در جایی که معنای عملیاتی دارد مجاز است (مثلاً حذف، فیلتر، export)

### Card و Data Panel

- پیش‌فرض: `background: transparent` و بدون radius و shadow
- ساختار: border-top یا border-bottom با `var(--line)`
- اگر containment لازم بود: `background: var(--surface)` و border hairline
- برای dashboard از «کارت‌های شیشه‌ای» و blur استفاده نمی‌کنیم.

### ورودی و فرم

- پس‌زمینهٔ شفاف یا surface black
- border hairline، radius کوچک یا صفر (نه pill مگر جست‌وجوی global)
- focus: border سفید؛ outline قابل‌مشاهده برای accessibility
- خطا، موفقیت و warning تنها رنگ‌های semantic می‌گیرند.

### جدول و لیست تراکنش

- ردیف‌ها با divider جدا می‌شوند.
- تاریخ، دسته‌بندی و note muted هستند؛ مبلغ و وضعیت پرداخت اولویت دارند.
- hover یک تغییر بسیار ظریف surface دارد.
- actionها ابتدا پنهان یا کم‌رنگ هستند و هنگام hover/focus قابل‌دسترسی می‌شوند.

### نمودار و داده

- محور، grid و labelها با خاکستری تیره/متن muted.
- درآمد و هزینه فقط رنگ semantic محدود دارند.
- legend و tooltip ساده، بدون shadow و شلوغی.
- از رنگ‌های متفاوت زیاد برای «زیباتر شدن» نمودار استفاده نمی‌کنیم.

## Landing

Landing باید نزدیک‌ترین بخش به روح OPX باشد:

1. **Hero:** جملهٔ بسیار بزرگ دربارهٔ کنترل مالی؛ بدون gradient یا mockup شلوغ.
2. **Proof/feature bands:** بخش‌های تمام‌عرض با hairline و متن editorial.
3. **Product moments:** screenshot یا تصویر محصول تمام‌عرض، بدون radius و قاب.
4. **Privacy message:** دادهٔ مالی تحت کنترل کاربر، با متن واضح و کم‌حرف.
5. **CTA:** دکمهٔ outline pill؛ دعوت به شروع رایگان یا ساخت حساب.
6. **Footer:** grid متنی، سه‌ستونه در دسکتاپ و stacked در موبایل.

Navigation Landing مینیمال است: لوگوتایپی Finely، حداکثر 2 تا 4 لینک و یک CTA. از navbar پر از آیکن، mega menu یا نوار sticky پررنگ پرهیز می‌کنیم.

## پنل `/app`

پنل باید ادامهٔ طبیعی Landing باشد، نه یک محصول با ظاهر متفاوت.

### ساختار

- navigation باریک متنی در دسکتاپ و drawer کم‌تزئین در موبایل.
- عنوان بزرگ صفحه، یک خط summary و سپس دادهٔ واقعی.
- action اصلی هر صفحه با outline pill؛ actionهای خطرناک و ثانویه کم‌رنگ‌تر.
- dividerها ساختار را تعریف می‌کنند؛ از تعداد زیاد card اجتناب می‌شود.

### Dashboard

- یک عنوان/عدد برجسته: net balance یا وضعیت ماه.
- income، expense و cashflow در grid خطی و بدون card chrome.
- نمودار تمام‌عرض و تراکنش‌های اخیر در بخش بعدی.
- در حالت بدون داده: empty state typographic با CTA واضح.

### صفحات داده‌ای

- Transactions: table/list اولویت‌دار، filter bar مینیمال و quick add واضح.
- Accounts/Categories: ردیف‌های قابل‌اسکن با balance یا budget، نه مجموعه‌ای از cardهای رنگی.
- Reports: یک سؤال در هر بخش؛ هر نمودار باید به تصمیم مالی کمک کند.
- Settings: گروه‌بندی با section heading و hairline، نه پنل‌های glass.

## Do / Don't

### انجام بده

- از canvas نزدیک‌به‌سیاه، متن سفید و dividerهای `#292a2c` استفاده کن.
- فاصلهٔ سخاوتمند و headlineهای سبک 400 را حفظ کن.
- تصویر و داده را بدون قاب و radius غیرضروری نمایش بده.
- برای تعامل‌های مهم focus state و کنتراست قابل‌دسترس بساز.
- برای مفاهیم مالی از رنگ فقط به‌عنوان معنا استفاده کن.

### انجام نده

- gradient، glow، glassmorphism یا drop shadow اضافه نکن.
- تصویر، screenshot و نمودار را بی‌دلیل گرد نکن.
- برای هر بخش card سفید یا colored tile نساز.
- display type را bold نکن.
- از رنگ‌های زیاد در navigation، button یا chart استفاده نکن.
- به‌خاطر ظاهر مینیمال، labelهای مهم مالی یا وضعیت‌ها را حذف نکن.

## Accessibility و responsive

- کنتراست متن و focus ring باید WCAG AA را پاس کند.
- همهٔ کنترل‌ها با keyboard قابل‌استفاده باشند.
- در mobile، headline scale پایین می‌آید اما همچنان تک‌وزن و فشرده می‌ماند.
- tableهای مالی در موبایل به list responsive تبدیل می‌شوند؛ اطلاعات حیاتی اول نمایش داده می‌شوند.
- RTL باید از ابتدای component API پشتیبانی شود، نه با اصلاح آخر کار.

## معیار پذیرش بصری

- [ ] Landing و پنل روی یک language بصری واحد هستند.
- [ ] پس‌زمینه، dividerها و متن با tokenهای این سند ساخته شده‌اند.
- [ ] هیچ shadow، blur یا gradient در UI عادی وجود ندارد.
- [ ] داده‌های مثبت/منفی تنها استفادهٔ رنگیِ semantic هستند.
- [ ] تایپوگرافی فارسی و انگلیسی در RTL/LTR درست و خوانا است.
- [ ] تجربهٔ موبایل و دسکتاپ کامل است.

## ارتباط با نقشهٔ مهاجرت

این سند، مرجع اجرای بخش «Design system و Landing» در `WEB_MIGRATION_PLAN.md` است. هر تصمیم UI جدید باید با این سند سازگار باشد یا صریحاً به‌روزرسانی شود.
