import { Skeleton } from "@/components/skeleton";
import { Suspense } from "react";
import { connection } from "next/server";
import { Badge, Card, EmptyState, PageHeader } from "@/components/panel";
import { RefreshHealth } from "@/components/refresh-health";
import { createClient } from "@/lib/supabase/server";
import { serviceClient } from "@/lib/supabase/service";
import { adminIds } from "@/lib/supabase/watch";

type Health = {
  connections: { used: number; active: number; most: number }; size: number; tables: { name: string; size: number; rows: number }[]; users: { all: number; new: number }; active: { day: number; week: number }; returned: { of: number; back: number };
  speed: { hour: string; count: number; under_500: number; under_1000: number; under_3000: number; busy: number }[]; errors: { source: string; code: string; message: string; path: string; count: number; this_hour: number; first_at: string; last_at: string }[]; push: { devices: number; last: string | null }; prices_at: string | null;
};
const whole = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 0 }); const one = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 1 });
const size = (bytes: number) => bytes > 1e9 ? `${one.format(bytes / 1e9)} گیگابایت` : `${one.format(bytes / 1e6)} مگابایت`; const share = (part: number, all: number) => all ? `${whole.format(part / all * 100)}٪` : "—";
const time = new Intl.DateTimeFormat("fa-IR", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Tehran" }); const hour = new Intl.DateTimeFormat("fa-IR", { hour: "2-digit", timeZone: "Asia/Tehran" });

export default function HealthPage() { return <><PageHeader title="سلامت سایت" description="فقط برای مدیر"><RefreshHealth /></PageHeader><Suspense fallback={<Skeleton />}><Report /></Suspense></>; }

async function ask(db: NonNullable<ReturnType<typeof serviceClient>>) { const begin = performance.now(); const { data, error } = await db.rpc("finely_health"); return { data, error, answer: performance.now() - begin }; }
async function Report() {
  await connection(); const { data: { user } } = await (await createClient()).auth.getUser(); const admins = adminIds();
  if (!user || (admins.length && !admins.includes(user.id))) return <Card><EmptyState icon="lock" title="این صفحه برای مدیر سایت است" /></Card>;
  if (!admins.length) return <Card><EmptyState icon="settings" title="هنوز مدیری تعیین نشده"><p>اگر سایت مال توست، این شناسه را در متغیر <code>ADMIN_USER_IDS</code> سرور بگذار:</p><code dir="ltr">{user.id}</code></EmptyState></Card>;
  const db = serviceClient(); if (!db) return <Card><EmptyState icon="settings" title="کلید سرور تنظیم نشده"><p><code>SUPABASE_SECRET_KEY</code> را در سرور بگذار.</p></EmptyState></Card>;
  const { data, error, answer } = await ask(db);
  if (error) return <Card><EmptyState icon="close" title={error.code?.startsWith("PGRST2") ? "دیتابیس هنوز به‌روز نشده" : "دیتابیس جواب نداد"}><p>{error.code?.startsWith("PGRST2") ? "به‌روزرسانی‌های پوشهٔ supabase/migrations را اجرا کن." : `کد ${error.code || "شبکه"}`}</p></EmptyState></Card>;
  const health = data as Health; const { connections, users, active, returned, speed, errors, push } = health; const sum = (key: "count" | "under_500" | "under_1000" | "under_3000" | "busy") => speed.reduce((total, row) => total + Number(row[key]), 0); const visits = sum("count"); const crowded = connections.used / connections.most; const recent = errors.reduce((total, item) => total + item.this_hour, 0);
  const problems = [answer > 1500 && `دیتابیس کند جواب می‌دهد (${whole.format(answer)} میلی‌ثانیه).`, crowded > .75 && `${share(connections.used, connections.most)} اتصال‌های دیتابیس پر است.`, visits >= 20 && sum("busy") / visits > .02 && `${share(sum("busy"), visits)} بازدیدهای یک روز اخیر با سرور شلوغ روبه‌رو شده‌اند.`, visits >= 20 && sum("under_3000") / visits < .9 && "از هر ده بازدید، بیش از یکی بالای ۳ ثانیه طول کشیده.", recent >= 20 && `${whole.format(recent)} خطا در همین ساعت.`].filter(Boolean) as string[];
  const facts: [string, string, string?][] = [["پاسخ دیتابیس", `${whole.format(answer)} میلی‌ثانیه`], ["اتصال‌ها", `${whole.format(connections.used)} از ${whole.format(connections.most)}`, `${whole.format(connections.active)} در حال کار`], ["حجم دیتابیس", size(health.size)], ["کاربرها", whole.format(users.all), `${whole.format(users.new)} تازه در این هفته`], ["فعال امروز", whole.format(active.day), `${whole.format(active.week)} در هفته`], ["برگشته‌ها", share(returned.back, returned.of), returned.of ? `${whole.format(returned.back)} از ${whole.format(returned.of)} نفری که ۱ تا ۴ هفته پیش آمدند` : "هنوز کسی یک هفته نشده"], ["دستگاه با اعلان", whole.format(push.devices), push.last ? `آخرین ارسال ${push.last}` : undefined], ["آخرین قیمت", health.prices_at ? time.format(new Date(health.prices_at)) : "—"]];
  return <>
    <p className={`message${problems.length ? " is-warning" : ""}`} role="status">{problems.length ? problems.join(" ") : "همه‌چیز خوب است."}</p>
    <div className="facts">{facts.map(([label, value, detail]) => <section className="card" key={label}><small>{label}</small><strong>{value}</strong>{detail && <small>{detail}</small>}</section>)}</div>
    <Card title="سرعت باز شدن در ۲۴ ساعت اخیر" aside={<span>{whole.format(visits)} بازدید</span>}>{visits ? <><p>{share(sum("under_500"), visits)} زیر نیم ثانیه، {share(sum("under_1000"), visits)} زیر یک ثانیه، {share(sum("under_3000"), visits)} زیر سه ثانیه.</p><div className="table-scroll"><table className="plain"><thead><tr><th>ساعت</th><th>بازدید</th><th>زیر ۱ ثانیه</th><th>شلوغ</th></tr></thead><tbody>{speed.slice(-12).reverse().map((row) => <tr key={row.hour}><td>{hour.format(new Date(row.hour))}</td><td>{whole.format(row.count)}</td><td>{share(row.under_1000, row.count)}</td><td>{whole.format(row.busy)}</td></tr>)}</tbody></table></div></> : <p className="hint">هنوز بازدیدی ثبت نشده.</p>}</Card>
    <Card title="خطاهای ۷ روز اخیر" className="card--list">{errors.length ? errors.map((item) => <div className="row" key={`${item.source}/${item.code}/${item.message}`}><Badge small icon={item.source === "server" ? "settings" : "user"} color={item.this_hour ? "#ec4647" : "#8a93a3"} /><span className="row__text"><strong><bdi dir="ltr">{item.code} {item.path}</bdi></strong><small><bdi dir="ltr">{item.message}</bdi></small><small>{item.source === "server" ? "سرور" : "مرورگر کاربر"} · آخرین بار {time.format(new Date(item.last_at))}</small></span><b>{whole.format(item.count)} بار</b></div>) : <p className="hint">خطایی ثبت نشده.</p>}</Card>
    <Card title="بزرگ‌ترین جدول‌ها" className="card--list">{health.tables.map((item) => <div className="row row--slim" key={item.name}><span className="row__text"><strong><bdi dir="ltr">{item.name}</bdi></strong><small>حدود {whole.format(item.rows)} ردیف</small></span><b>{size(item.size)}</b></div>)}</Card>
  </>;
}
