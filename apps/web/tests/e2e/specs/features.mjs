import { browser, sql, ok, done, sl } from "../lib.mjs";
import http from "node:http";
import fs from "node:fs";
import { execSync } from "node:child_process";
const seen = [];
http
  .createServer((q, r) => {
    r.setHeader("Access-Control-Allow-Origin", "*");
    r.setHeader("Access-Control-Allow-Headers", "*");
    if (q.method === "OPTIONS") return r.end();
    let b = "";
    q.on("data", (d) => (b += d)).on("end", () => {
      if (q.headers.authorization !== "Bearer goodkey7731") {
        r.statusCode = 401;
        return r.end("{}");
      }
      if (q.url.endsWith("/models")) return r.end(JSON.stringify({ data: [{ id: "m-1" }, { id: "m-2" }] }));
      const j = JSON.parse(b);
      seen.push(j);
      const sys = j.messages[0].content;
      const out = sys.includes("TYPE|CATEGORY")
        ? "income|حقوق|2500000|2020-02-01|پاداش"
        : sys.includes("CategoryName|Amount")
          ? "خوراک و رستوران|3000000|کمی بالاتر از میانگین\nناشناس|5|x"
          : sys.includes("exactly one name")
            ? "خرید روزانه"
            : "## خلاصه\n- **خوراک** زیاد شده <img src=x onerror=window.__xss=1>\nپایان";
      r.setHeader("Content-Type", "text/event-stream");
      const p = out.match(/[\s\S]{1,7}/g);
      let i = 0;
      const t = setInterval(() => {
        if (i < p.length) r.write(`data: ${JSON.stringify({ choices: [{ delta: { content: p[i++] } }] })}\r\n\r\n`);
        else {
          r.write(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 11, completion_tokens: 7 } })}\n\ndata: [DONE]\n\n`);
          r.end();
          clearInterval(t);
        }
      }, 8);
    });
  })
  .listen(3990);
const A = await browser("f", 9391);
const x = "(select id from auth.users where email='f@x.io')";
const q = (s) => sql(s.replaceAll("$U", x));
sql("delete from auth.users where email='f@x.io'");
await A.go("/signup");
await A.ev("document.querySelector('[name=email]').value='f@x.io';document.querySelector('[name=password]').value='password1';document.querySelector('form').requestSubmit()");
await A.until("location.pathname==='/onboarding'");
await A.fill("چه صدایت", "کاربر");
await A.click("شروع کن");
await A.until("location.pathname==='/app'&&document.querySelector('.hero-card')");
const close = async () => {
  await A.ev("document.querySelector('dialog[open] [aria-label=بستن]').click()");
  await A.closed();
};
const type = (sel, v) =>
  A.ev(`const e=document.querySelector(${JSON.stringify(sel)});Object.getOwnPropertyDescriptor(e.constructor.prototype,'value').set.call(e,${JSON.stringify(v)});e.dispatchEvent(new Event('input',{bubbles:true}))`);
const key = (sel, k) => A.ev(`document.querySelector(${JSON.stringify(sel)}).dispatchEvent(new KeyboardEvent('keydown',{key:${JSON.stringify(k)},bubbles:true,cancelable:true}))`);
const file = (name, b64) =>
  A.ev(
    `const f=new File([Uint8Array.from(atob('${b64}'),c=>c.charCodeAt(0))],'${name}');const d=new DataTransfer();d.items.add(f);const i=document.querySelector('input[type=file][accept*=json]');i.files=d.files;i.dispatchEvent(new Event('change',{bubbles:true}))`,
  );
// N shortcut, tags
await A.go("/app/goals");
await A.ev("document.body.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyN',key:'د',bubbles:true}))");
await A.until("document.querySelector('dialog[open] .input--hero')");
await A.fill("مبلغ", "100000");
await A.fill("یادداشت", "ناهار اداره");
await type("dialog .tag-input input", "کار");
await key("dialog .tag-input input", "Enter");
await type("dialog .tag-input input", "سفر،");
await A.click("ثبت تراکنش");
await A.closed();
ok("N opens add from any page; tags saved", q("select array_to_string(tags,'/')||'|'||amount from finely.transactions where user_id=$U") === "کار/سفر|1000000", q("select tags from finely.transactions where user_id=$U"));
await A.go("/app?new=1");
await A.until("document.querySelector('dialog[open] .input--hero')");
ok("app shortcut opens the form and cleans the address", (await A.ev("return location.search")) === "");
await close();
// suggestion from history
q(
  "insert into finely.transactions(user_id,transaction_type,amount,occurred_on,account_id,category_id,note,tags) select $U,'expense',500000*g,(current_date-g*20)::date,(select id from finely.accounts where user_id=$U and name='کارت بانکی'),(select id from finely.categories where user_id=$U and name='حمل‌ونقل'),'اسنپ',case when g=1 then array['سفر'] else '{}' end from generate_series(1,4) g",
);
await A.go("/app/transactions");
await A.click("ثبت تراکنش");
await A.fill("یادداشت", "اسنپ");
await A.click("دسته را بگذارم");
ok("category suggested from history", await A.ev("return [...document.querySelectorAll('dialog [role=combobox]')].some(s=>s.innerText.trim()==='حمل‌ونقل')"));
await close();
// balance warning
await A.go("/app/accounts");
await A.click("کارت بانکی");
await A.fill("ماندهٔ اولیه", "1000000");
await A.click("ذخیره");
await A.closed();
ok("account totals", (await A.text()).includes("۵ تراکنش"), await A.text());
await A.go("/app/transactions");
await A.click("ثبت تراکنش");
await A.fill("مبلغ", "9000000");
await A.click("ثبت تراکنش");
await A.until("document.querySelector('dialog .message.is-warning')");
const n0 = q("select count(*) from finely.transactions where user_id=$U");
await A.click("با این حال");
await A.closed();
ok("low balance asks once, then saves", n0 === "5" && q("select count(*) from finely.transactions where user_id=$U") === "6");
// filters
await A.click("تاریخ و برچسب");
await A.until("document.querySelector('.filter-card')");
await A.fill("برچسب", "سفر");
ok("tag filter", (await A.text()).includes("۲ تراکنش"), await A.text());
await A.go("/app/goals");
await A.go("/app/transactions");
ok("filters remembered", (await A.text()).includes("۲ تراکنش"));
const D = execSync("date +%Y-%m-%d").toString().trim();
await A.ev(`sessionStorage.setItem('finely.filters',JSON.stringify({from:'${D}',to:'${D}'}))`);
await A.go("/app/transactions");
ok("date range", (await A.text()).includes("| ۲ تراکنش"), await A.text());
await A.click("پاک کردن فیلترها");
ok("filters cleared", (await A.text()).includes("۶ تراکنش"));
await A.ev("window.__c='';const o=URL.createObjectURL;URL.createObjectURL=b=>{b.text().then(t=>window.__c=t);return o(b)}");
await A.click("خروجی CSV");
await A.until("window.__c");
ok("csv has tags and all rows", (await A.ev("return window.__c.split('\\r\\n').length")) === 7 && (await A.ev("return window.__c")).includes("کار، سفر"));
// categories: icon, budget, rollover, reorder
await A.go("/app/categories");
await A.click("خوراک و رستوران");
await A.ev("document.querySelector('dialog [aria-label=\"آیکون gift\"]').click()");
await A.fill("بودجهٔ ماهانه", "500000");
await A.ev("document.querySelector('dialog [type=checkbox]').click()");
await A.click("ذخیره");
await A.closed();
ok("category icon + budget + rollover", q("select c.icon||'/'||b.monthly_limit||'/'||b.rollover from finely.budgets b join finely.categories c on c.id=b.category_id where b.user_id=$U") === "gift/5000000/true");
await A.click("مرتب‌سازی");
await A.ev("document.querySelector('[aria-label=\"پایین بردن خوراک و رستوران\"]').click()");
await sl(700);
const order = "select string_agg(name,',' order by sort_order) from (select * from finely.categories where user_id=$U and category_type='expense' order by sort_order limit 2) t";
ok("reorder saved", q(order) === "خرید روزانه,خوراک و رستوران", q(order));
q("update finely.budgets set starts_on=current_date-60 where user_id=$U");
await A.go("/app/budgets");
ok("rollover adds last month's rest", (await A.text()).includes("۵۰۰ هزار تومان از ماه قبل اضافه شده"), await A.text());
await A.until("document.querySelector('.sidebar .count')");
ok("sidebar badge for the exceeded budget", (await A.ev("return document.querySelector('.sidebar .count').innerText")) === "۱");
// goals
await A.go("/app/goals");
await A.click("هدف تازه");
await A.fill("نام هدف", "لپ‌تاپ");
await A.fill("مبلغ هدف", "60000000");
await A.fill("تا الان", "15000000");
await A.fill("یادداشت", "مدل ۱۴");
await A.click("ذخیره");
await A.closed();
await A.until("document.querySelector('.tile')");
ok("goal starts with savings", (await A.text()).includes("۲۵٪") && (await A.text()).includes("مدل ۱۴"));
// installments
await A.go("/app/installments");
await A.click("قسط تازه");
await A.fill("نام", "وام");
await A.fill("مبلغ هر قسط", "1000000");
await A.click("۶ ماه");
ok("total shown", await A.ev("return document.querySelector('dialog').innerText.includes('۶٬۰۰۰٬۰۰۰')"));
await A.click("ذخیره");
await A.closed();
await A.click("همهٔ قسط‌ها");
await A.ev("document.querySelector('[aria-label=\"پرداخت قسط ۳\"]').click()");
await A.until("[...document.querySelectorAll('dialog[open]')].some(d=>d.innerText.includes('از کدام حساب'))");
await A.ev("[...document.querySelectorAll('dialog[open]')].find(d=>d.innerText.includes('از کدام حساب')).querySelector('form').requestSubmit()");
await A.until("document.querySelector('[aria-label=\"لغو پرداخت قسط ۳\"]')");
ok("any instalment can be paid", q("select installment_number from finely.installment_payments where user_id=$U and paid_on is not null") === "3");
await A.ev("document.querySelector('[aria-label=\"لغو پرداخت قسط ۳\"]').click()");
await A.until("document.querySelector('[aria-label=\"پرداخت قسط ۳\"]')");
ok("and undone", true);
await close();
// investments sell all + note
await A.go("/app/investments");
await A.click("خرید یا فروش");
await A.fill("مقدار", "2.5");
await A.fill("کل مبلغ", "100000000");
await A.fill("یادداشت", "بازار");
await A.click("ثبت خرید");
await A.closed();
await A.until("document.querySelector('.row--button')");
await A.click("خرید یا فروش");
await A.click("فروش");
await A.click("فروش همه");
await A.fill("کل مبلغ", "120000000");
await A.click("ثبت فروش");
await A.closed();
ok("sell all empties the holding", q("select sum(case transaction_type when 'buy' then quantity else -quantity end)=0 and max(note)='بازار' from finely.investment_transactions where user_id=$U") === "t");
// reports
await A.go("/app/reports");
let t = await A.text();
ok("tag report, year table, budget, investing", t.includes("برچسب‌ها") && t.includes("جدول سال") && t.includes("بودجه در") && t.includes("کل خریدها"), t.slice(-900));
await A.click("همه");
await A.click("سفر");
ok("tag opens its rows", (await A.ev("return document.querySelectorAll('.row-group .row').length")) === 2);
// overview
await A.go("/app");
await A.until("document.querySelector('.networth')");
t = await A.text();
ok("net worth + insights", t.includes("دارایی خالص") && t.includes("به چشم می‌آید") && t.includes("از سقف رد شده") && t.includes("قسط «وام»"), t.slice(0, 900));
// ai
await A.go("/app/budgets");
await A.click("پیشنهاد بودجه");
await A.until("document.querySelector('dialog').innerText.includes('اول یک سرویس')");
ok("AI features explain how to connect", true);
await close();
await A.go("/app/insights");
await A.fill("سرویس", "سازگار");
await A.fill("نشانی", "http://localhost:3990/v1");
await A.fill("کلید API", "bad");
await A.click("گرفتن فهرست");
await A.until("document.querySelector('.message.is-error')?.innerText.includes('کلید را نپذیرفت')");
ok("bad key explained", true);
await A.fill("کلید API", "goodkey7731");
await A.click("گرفتن فهرست");
await A.until(
  "(document.querySelector('.select__list')||[...document.querySelectorAll('[role=combobox]')].find(e=>e.innerText.trim()==='m-1')?.click(),[...document.querySelectorAll('[role=option]')].some(o=>o.innerText.trim()==='m-2'))",
);
await A.click("ذخیره");
await A.until("document.querySelector('.chat__form')");
await A.click("تحلیل تازه");
await A.until("document.querySelector('.analysis__footer')");
ok(
  "analysis rendered without markup injection",
  await A.ev("return document.querySelector('.markdown h3').innerText==='خلاصه'&&!!document.querySelector('.markdown li strong')&&!document.querySelector('.markdown img')&&!window.__xss"),
);
const sent = JSON.stringify(seen);
ok("only category totals were sent", sent.includes("خوراک و رستوران") && !/ناهار اداره|اسنپ|کارت بانکی|سفر/.test(sent));
await A.click("این ماه کجا");
await A.until("document.querySelectorAll('.bubble').length===2&&!document.querySelector('[aria-label=توقف]')");
await A.go("/app/insights");
ok("chat kept, usage logged", (await A.ev("return document.querySelectorAll('.bubble').length")) === 2 && (await A.text()).includes("مصرف تو"));
ok(
  "key never reaches our database or server",
  !execSync("docker exec finely-test-db pg_dump -a -U postgres", { maxBuffer: 1e9 }).includes("goodkey7731") && (await A.ev("return Object.keys(localStorage).filter(k=>k.startsWith('finely.ai')).length")) >= 3,
);
await A.go("/app/transactions");
await A.click("ثبت تراکنش");
await type("dialog .sentence textarea", "پاداش گرفتم");
await A.click("پر کن");
await A.until("document.querySelector('dialog .input--hero').value==='۲٬۵۰۰٬۰۰۰'");
ok("sentence fills but does not save", q("select count(*) from finely.transactions where user_id=$U") === "6");
await close();
await A.click("ثبت تراکنش");
await A.fill("یادداشت", "پنیر و ماست");
await A.until("document.querySelector('dialog .suggestion')||[...document.querySelectorAll('dialog [role=combobox]')].some(s=>s.innerText.trim()==='خرید روزانه')");
await sl(1200);
ok("AI category guess asked", JSON.stringify(seen).includes("پنیر و ماست"));
await close();
await A.go("/app/budgets");
await A.click("پیشنهاد بودجه");
await A.click("پیشنهاد بده");
await A.click("ثبت سقف‌ها");
await A.closed();
ok(
  "suggested budget applied, unknown name ignored",
  q("select string_agg(monthly_limit||'/'||rollover,',') from finely.budgets where user_id=$U") === "30000000/true",
  q("select string_agg(monthly_limit||'/'||rollover,',') from finely.budgets where user_id=$U"),
);
// anthropic + google wire formats, stubbed in the page
for (const [p, sse, host] of [
  [
    "Anthropic",
    [
      { type: "message_start", message: { usage: { input_tokens: 5 } } },
      { type: "content_block_delta", delta: { type: "thinking_delta", thinking: "zzz" } },
      { type: "content_block_delta", delta: { type: "text_delta", text: "سلام کلود" } },
      { type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 3 } },
    ],
    "api.anthropic.com",
  ],
  ["Google", [{ candidates: [{ content: { parts: [{ text: "zzz", thought: true }, { text: "سلام جمنای" }] }, finishReason: "STOP" }] }], "generativelanguage"],
]) {
  await A.go("/app/insights");
  await A.ev(
    `const f=window.fetch;window.fetch=(u,i)=>String(u).includes('${host}')?(window.__r={u:String(u),h:i.headers,b:i.body},Promise.resolve(new Response(${JSON.stringify(sse.map((e) => "data: " + JSON.stringify(e) + "\r\n\r\n").join(""))}))):f(u,i)`,
  );
  await A.click("اتصال");
  await A.fill("سرویس", p);
  await A.fill("کلید API", "k");
  await A.fill("مدل", "mm");
  await A.click("ذخیره");
  await A.until("document.querySelector('.chat__form')");
  await type(".chat__form input", "سلام");
  await A.ev("document.querySelector('[aria-label=فرستادن]').click()");
  await A.until("[...document.querySelectorAll('.bubble')].at(-1)?.innerText.startsWith('سلام ')&&!document.querySelector('[aria-label=توقف]')");
  const r = await A.ev("return window.__r"),
    last = await A.ev("return [...document.querySelectorAll('.bubble')].at(-1).innerText");
  ok(
    p + " format",
    last.trim() === (p === "Google" ? "سلام جمنای" : "سلام کلود") && !r.u.includes("k&") && (p === "Google" ? r.h["x-goog-api-key"] === "k" : r.h["x-api-key"] === "k" && JSON.parse(r.b).messages[0].role === "user"),
    JSON.stringify([last, r.u, r.h]),
  );
}
// backup round trip
await A.go("/app/settings");
await A.ev("window.__c='';const o=URL.createObjectURL;URL.createObjectURL=b=>{b.text().then(t=>window.__c=t);return o(b)}");
await A.click("گرفتن پشتیبان");
await A.until("window.__c");
const backup = await A.ev("return window.__c");
const snap = () =>
  ["accounts", "categories", "transactions", "budgets", "goals", "goal_contributions", "installments", "installment_payments", "investments", "investment_transactions"]
    .map((t) => q(`select count(*)||':'||md5(string_agg((to_jsonb(x)-'updated_at')::text,',' order by id)) from finely.${t} x where user_id=$U`))
    .join("|");
const s0 = snap();
ok("backup has no secrets", !/goodkey|x-api|finely\.ai/.test(backup));
q("delete from finely.transactions where user_id=$U and note='اسنپ'");
q("delete from finely.goals where user_id=$U");
q("delete from finely.investments where user_id=$U");
const b64 = Buffer.from(backup).toString("base64");
await file("b.json", b64);
await A.click("وارد کن");
await A.closed();
await A.until("[...document.querySelectorAll('[role=status]')].some(e=>e.innerText.includes('وارد شد'))");
ok("restore brings everything back exactly", snap() === s0, snap() + "\n" + s0);
await A.until("[...document.querySelectorAll('button')].some(b=>b.innerText.includes('وارد کردن فایل')&&!b.disabled)");
await file("x.json", Buffer.from("{}").toString("base64"));
await A.until("document.querySelector('.card .message.is-error')?.innerText.includes('پشتیبان Finely نیست')");
ok("foreign file refused", true);
// desktop zip
fs.rmSync("dz", { recursive: true, force: true });
fs.mkdirSync("dz");
const w = (n, d) => fs.writeFileSync(`dz/${n}.json`, JSON.stringify(d));
const c = "2026-01-02T10:00:00.000Z";
w("accounts", [
  { id: "a1", name: "Cash", color: "#4ade80", icon: "wallet", createdAt: c },
  { id: "a2", name: "Card", color: "#60a5fa", icon: "banknote", createdAt: c },
]);
w("categories", [
  { id: "c1", name: "Food & Dining", type: "expense", color: "#fb923c", icon: "utensils", budget: 300, rollover: true },
  { id: "c2", name: "Salary", type: "income", color: "#4ade80", icon: "briefcase" },
]);
w("transactions", [
  { id: "t1", amount: 12.5, type: "expense", category: "c1", date: "2026-01-05", note: "lunch", tags: ["work"], accountId: "a1", createdAt: c },
  { id: "t2", amount: 100, type: "transfer", category: "", date: "2026-01-06", note: "", accountId: "a2", toAccountId: "a1", createdAt: c },
  { id: "t3", amount: 5, type: "transfer", category: "", date: "2026-01-06", note: "", accountId: "a2", toAccountId: "gone", createdAt: c },
]);
w("goals", [{ id: "g1", name: "Trip", targetAmount: 1000, currentAmount: 250, color: "#4ade80", icon: "plane", deadline: "2027-01-01", createdAt: c }]);
w("installments", [
  {
    id: "i1",
    name: "Loan",
    monthlyAmount: 50,
    totalInstallments: 3,
    startDate: "2026-01-10",
    color: "#4ade80",
    createdAt: c,
    payments: [
      { id: "p", installmentNumber: 1, dueDate: "2026-01-10", paidDate: "2026-01-09", amount: 50, isPaid: true },
      { id: "p2", installmentNumber: 2, dueDate: "2026-02-10", amount: 50, isPaid: false },
    ],
  },
]);
w("investments", [{ id: "v1", assetId: "btc", quantity: 1, createdAt: c, transactions: [{ id: "x1", type: "buy", quantity: 0.5, date: "2026-01-07", valueTomanAtTime: 1000, createdAt: c }] }]);
w("settings", { currency: "USD" });
execSync("rm -f d.zip; cd dz && zip -qr ../d.zip .");
const zip = fs.readFileSync("d.zip").toString("base64");
const before = q("select count(*) from finely.transactions where user_id=$U");
for (let i = 0; i < 2; i++) {
  await A.go("/app/settings");
  await file("d.zip", zip);
  await A.fill("هر ۱ USD", "100000");
  await A.click("وارد کن");
  await A.closed();
  await A.until("[...document.querySelectorAll('[role=status]')].map(e=>e.innerText).join().includes('۱ مورد ناقص')");
}
ok(
  "desktop import converts, skips broken rows, and does not double",
  q("select count(*) from finely.transactions where user_id=$U") === String(+before + 2) &&
    q("select amount||'/'||array_to_string(tags,'')||'/'||note from finely.transactions where user_id=$U and note='lunch'") === "12500000/work/lunch" &&
    q("select sum(gc.amount)||'/'||max(g.target_amount) from finely.goals g join finely.goal_contributions gc on gc.goal_id=g.id where g.user_id=$U and g.name='Trip'") === "250000000/1000000000" &&
    q("select count(*) from finely.installment_payments p join finely.installments i on i.id=p.installment_id where i.user_id=$U and i.name='Loan'") === "1" &&
    q("select amount_paid from finely.investment_transactions t join finely.investments i on i.id=t.investment_id where i.asset_code='btc' and i.user_id=$U") === "10000",
);
fs.writeFileSync("dz/accounts.json", JSON.stringify({ __finelyVault: 1, iv: "", tag: "", data: "" }));
execSync("rm -f d.zip; cd dz && zip -qr ../d.zip .");
await A.go("/app/settings");
await file("d.zip", fs.readFileSync("d.zip").toString("base64"));
await A.until("document.querySelector('.card .message.is-error')?.innerText.includes('رمزنگاری شده')");
ok("encrypted desktop backup explained", true);
// restore into another account
const B = await browser("g", 9392);
sql("delete from auth.users where email='g@x.io'");
await B.go("/signup");
await B.ev("document.querySelector('[name=email]').value='g@x.io';document.querySelector('[name=password]').value='password1';document.querySelector('form').requestSubmit()");
await B.until("location.pathname==='/onboarding'");
await B.fill("چه صدایت", "ب");
await B.click("شروع کن");
await B.until("location.pathname==='/app'");
await B.go("/app/settings");
await B.ev(
  `const f=new File([Uint8Array.from(atob('${b64}'),c=>c.charCodeAt(0))],'b.json');const d=new DataTransfer();d.items.add(f);const i=document.querySelector('input[type=file][accept*=json]');i.files=d.files;i.dispatchEvent(new Event('change',{bubbles:true}))`,
);
await B.click("وارد کن");
await B.closed();
ok(
  "backup moves to another account",
  sql(
    "select (select count(*) from finely.transactions t join finely.categories c on c.id=t.category_id and c.user_id=t.user_id where t.user_id=u.id)||'/'||(select count(*) from finely.categories where user_id=u.id) from auth.users u where email='g@x.io'",
  ) === "6/12",
);
B.close();
// black theme, sign out clears key
await A.go("/app/settings");
await A.click("سیاه");
await A.until("document.documentElement.hasAttribute('data-black')");
await A.go("/app");
ok("pure black survives reload", (await A.ev("return getComputedStyle(document.body).backgroundColor")) === "rgb(0, 0, 0)", await A.ev("return getComputedStyle(document.body).backgroundColor"));
await A.until("document.querySelector('.networth')");
await A.ev("document.querySelector('.sidebar [aria-label=\"خروج از حساب\"]').click()");
await A.until("location.pathname==='/'");
ok("sign out removes the key", (await A.ev("return Object.keys(localStorage).some(k=>k.endsWith('.config'))")) === false, await A.ev("return JSON.stringify([location.href,Object.keys(localStorage)])"));
const m = await A.ev("return (await fetch('/manifest.webmanifest')).json()");
ok("manifest with add shortcut", m.shortcuts?.[0]?.url === "/app?new=1");
A.close();
done();
