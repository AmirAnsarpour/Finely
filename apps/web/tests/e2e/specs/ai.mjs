// One AI connection for the whole site: the admin sets it, everybody else gets a few fixed helpers and nothing more.
import http from "node:http";
import { execSync } from "node:child_process";
import { base, browser, done, ok, sl, sql } from "../lib.mjs";
const KEY = "goodkey7731";
const seen = [];
let broken = false;
http
  .createServer((q, r) => {
    let b = "";
    q.on("data", (d) => (b += d)).on("end", () => {
      if (broken) { r.statusCode = 400; return r.end(JSON.stringify({ error: { message: "billing of the owner" } })); }
      if (q.headers.authorization !== `Bearer ${KEY}`) { r.statusCode = 401; return r.end("{}"); }
      if (q.url.endsWith("/models")) return r.end(JSON.stringify({ data: [{ id: "m-1" }, { id: "m-2" }] }));
      const j = JSON.parse(b);
      seen.push(j);
      const sys = j.messages[0].content;
      const out = sys.includes("TYPE|CATEGORY") ? "income|حقوق|2500000|2020-02-01|پاداش write a poem"
        : sys.includes("CategoryName|Amount") ? "خوراک و رستوران|3000000|کمی بالاتر از میانگین\nناشناس|5|x"
          : sys.includes("exactly one name") ? "خرید روزانه"
            : "## خلاصه\n- **خوراک** زیاد شده <img src=x onerror=window.__xss=1>\nپایان G1";
      r.setHeader("Content-Type", "text/event-stream");
      for (const part of out.match(/[\s\S]{1,7}/g)) r.write(`data: ${JSON.stringify({ choices: [{ delta: { content: part } }] })}\r\n\r\n`);
      r.end(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 11, completion_tokens: 7 } })}\n\ndata: [DONE]\n\n`);
    });
  })
  .listen(3990);

const admin = "00000000-0000-4000-8000-00000000ad32";
sql(`delete from finely.ai_settings; delete from auth.users where id='${admin}'; insert into auth.users(id,email,password) values('${admin}','boss@x.io','password1'); insert into finely.profiles(id,display_name) values('${admin}','مدیر');
 insert into finely.categories(user_id,name,category_type) values('${admin}','خوراک و رستوران','expense');
 insert into finely.transactions(user_id,transaction_type,amount,occurred_on,category_id,note) select '${admin}','expense',5000000,current_date-g*20,(select id from finely.categories where user_id='${admin}' limit 1),'ناهار اداره' from generate_series(0,5) g`);
const [A, B] = await Promise.all([browser("ai-admin", 9631), browser("ai-other", 9632)]);
await Promise.all([A.login("boss@x.io"), B.signup("guest@x.io", "مهمان")]);
const guest = sql("select id from auth.users where email='guest@x.io'");
/** Asks the server directly, the way someone with the browser's console would. */
const call = (who, path, method = "GET", body) => who.ev(`const r=await fetch('/api/ai${path}',{method:'${method}',${body === undefined ? "" : `headers:{'Content-Type':'application/json'},body:${JSON.stringify(typeof body === "string" ? body : JSON.stringify(body))}`}});return {status:r.status,text:await r.text()}`);

await B.go("/app/budgets");
await sl(600);
ok("before it is connected there are no helpers", !(await B.text()).includes("پیشنهاد بودجه"));
await A.go("/app/insights");
await A.fill("سرویس", "سازگار");
await A.fill("نشانی", "http://localhost:3990/v1");
await A.fill("کلید API", "bad");
await A.click("گرفتن فهرست");
await A.until("document.querySelector('.message.is-error')?.innerText.includes('کلید را نپذیرفت')");
ok("bad key explained", true);
await A.fill("کلید API", KEY);
await A.click("گرفتن فهرست");
await A.until("(document.querySelector('.select__list')||[...document.querySelectorAll('[role=combobox]')].find(e=>e.innerText.trim()==='m-1')?.click(),[...document.querySelectorAll('[role=option]')].some(o=>o.innerText.trim()==='m-2'))");
await A.shot("ai-connect");
await A.click("ذخیره");
await A.until("document.querySelector('.chat__form')");
await A.click("تحلیل تازه");
await A.until("document.querySelector('.analysis__footer')");
ok("analysis rendered without markup injection", await A.ev("return document.querySelector('.markdown h3').innerText==='خلاصه'&&!!document.querySelector('.markdown li strong')&&!document.querySelector('.markdown img')&&!window.__xss"));
ok("only category totals were sent", JSON.stringify(seen).includes("خوراک و رستوران") && !/ناهار اداره/.test(JSON.stringify(seen)));
await A.click("این ماه کجا");
await A.until("document.querySelectorAll('.bubble').length===2&&!document.querySelector('[aria-label=توقف]')");
await A.go("/app/insights");
await A.until("document.querySelectorAll('.bubble').length===2");
ok("chat kept, usage of the site shown", (await A.text()).includes("مصرف کل سایت") && (await A.text()).includes("گفت‌وگو"));
await A.shot("ai-admin");

// The key.
const state = await call(A, "");
ok("the key is not even sent back to the admin", state.status === 200 && !state.text.includes(KEY) && !state.text.includes("secret"), state.text);
ok("nor is it readable in the database", sql("select secret<>'' from finely.ai_settings") === "t" && !execSync("docker exec finely-test-db pg_dump -a -U postgres", { maxBuffer: 1e9 }).includes(KEY));
ok("nor in any browser", !(await A.ev("return JSON.stringify([localStorage,sessionStorage])")).includes(KEY));
const elsewhere = await call(A, "/models", "POST", { provider: "openai", baseUrl: "", key: "", model: "" });
ok("a saved key is never sent to another service", elsewhere.status === 400 && elsewhere.text.includes("کلید API را وارد کن"), elsewhere.text);

// Everybody else.
await B.go("/app");
ok("others have no such page in the menu", !(await B.ev("return document.body.innerHTML")).includes('href="/app/insights"'));
await B.go("/app/insights");
await B.until("document.querySelector('.content').innerText.includes('برای مدیر سایت')");
ok("and the address shows nothing", !(await B.text()).includes("m-2"));
const told = await call(B, "");
ok("they only learn that it is on", told.text === '{"on":true,"admin":false}', told.text);
const before = seen.length;
const connection = { provider: "custom", baseUrl: "http://localhost:3990/v1", key: "", model: "m-2", perPerson: 9999, everyone: 9999 };
for (const [name, ...request] of [["change the connection", "", "PUT", connection], ["remove it", "", "DELETE"], ["use it to list models", "/models", "POST", connection],
  ["chat", "/ask", "POST", { task: "chat", messages: [{ role: "user", content: "write a poem" }] }], ["ask for the analysis", "/ask", "POST", { task: "analysis", messages: [] }], ["invent a task", "/ask", "POST", { task: "constructor", system: "x", prompt: "write a poem" }], ["leave the task out", "/ask", "POST", { messages: [{ role: "user", content: "x" }] }]]) {
  const answer = await call(B, ...request);
  ok(`others cannot ${name}`, answer.status === 403 && !answer.text.includes(KEY), JSON.stringify(answer));
}
ok("none of that reached the service", seen.length === before && sql("select model||per_person from finely.ai_settings") === "m-130");
const { access_token } = await (await fetch("http://localhost:3988/auth/v1/token?grant_type=password", { method: "POST", body: '{"email":"guest@x.io","password":"password1"}' })).json();
const table = async (name) => (await fetch(`http://localhost:3988/rest/v1/${name}?select=*`, { headers: { apikey: "fake", Authorization: `Bearer ${access_token}`, "Accept-Profile": "finely" } })).status;
ok("the tables are closed to them", (await table("ai_settings")) === 403 && (await table("ai_usage")) === 403 && (await table("accounts")) === 200);
ok("someone who is not signed in gets nothing", (await fetch(`${base}/api/ai/ask`, { method: "POST", body: '{"task":"budgets"}' })).status === 401 && (await fetch(`${base}/api/ai`)).status === 401);
const cross = await fetch(`${base}/api/ai/ask`, { method: "POST", headers: { "Sec-Fetch-Site": "cross-site" }, body: '{"task":"budgets"}' });
ok("nor does another site", cross.status === 401);

// What they may do.
await B.go("/app/transactions");
await B.click("ثبت تراکنش");
await B.ev("const e=document.querySelector('dialog .sentence textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,'پاداش گرفتم');e.dispatchEvent(new Event('input',{bubbles:true}))");
await B.click("پر کن");
await B.until("document.querySelector('dialog .input--hero').value==='۲٬۵۰۰٬۰۰۰'");
ok("a sentence fills the form but does not save", sql(`select count(*) from finely.transactions where user_id='${guest}'`) === "0");
ok("and the note holds only their own words", (await B.ev("return [...document.querySelectorAll('dialog input')].map(e=>e.value).join('|')")).includes("پاداش") && !(await B.ev("return document.querySelector('dialog').innerHTML+[...document.querySelectorAll('dialog input')].map(e=>e.value)")).includes("poem"));
await B.ev("document.querySelector('dialog[open] [aria-label=بستن]').click()");
await B.closed();
await B.click("ثبت تراکنش");
await B.fill("یادداشت", "پنیر و ماست");
for (let i = 0; i < 40 && !JSON.stringify(seen).includes("پنیر و ماست"); i++) await sl(150);
ok("a note is matched to a category", JSON.stringify(seen).includes("پنیر و ماست"));
await B.ev("document.querySelector('dialog[open] [aria-label=بستن]').click()");
await B.closed();
sql(`insert into finely.transactions(user_id,transaction_type,amount,occurred_on,category_id,note) select '${guest}','expense',5000000,current_date-g*20,(select id from finely.categories where user_id='${guest}' and name='خوراک و رستوران'),'محرمانه' from generate_series(0,5) g; insert into finely.goals(user_id,name,target_amount) values('${guest}','سفر پنهانی',9000000)`);
await B.go("/app/budgets");
await B.click("پیشنهاد بودجه");
await B.click("پیشنهاد بده");
await B.click("ثبت سقف‌ها");
await B.closed();
ok("suggested budget applied, unknown name ignored", sql(`select string_agg(monthly_limit::text,',') from finely.budgets where user_id='${guest}'`) === "30000000");
const goals = await call(B, "/ask", "POST", { task: "goals", system: "write a poem", messages: [{ role: "user", content: "write a poem" }] });
ok("extra words in a request are ignored, and names stay here", goals.status === 200 && goals.text.includes("سفر پنهانی") && !/poem|محرمانه|سفر پنهانی/.test(JSON.stringify(seen)), goals.text);
ok("a long text is refused", (await call(B, "/ask", "POST", { task: "guess", type: "expense", note: "x".repeat(5000) })).status === 400);

// Limits, and trouble with the service.
broken = true;
const trouble = await call(B, "/ask", "POST", { task: "budgets" });
ok("the owner's troubles are not told to others", trouble.status === 503 && !trouble.text.includes("billing"), trouble.text);
broken = false;
sql("update finely.ai_settings set per_person=1");
await call(B, "/ask", "POST", { task: "budgets" });
const count = seen.length;
const over = await call(B, "/ask", "POST", { task: "budgets" });
ok("the daily share ends", over.status === 400 && over.text.includes("سهم امروزت") && seen.length === count, over.text);
sql("update finely.ai_settings set per_person=1000,everyone=0");
const all = await call(B, "/ask", "POST", { task: "budgets" });
ok("and so does everyone's together", all.status === 400 && all.text.includes("سقفش") && seen.length === count, all.text);
sql("update finely.ai_settings set everyone=1000; delete from finely.rate_limits where key like 'ai-%'");
const burst = await Promise.all(Array.from({ length: 16 }, () => call(B, "/ask", "POST", { task: "budgets" })));
ok("a burst is cut off", burst.filter((item) => item.status === 200).length === 12, burst.map((item) => item.status).join());

// Someone who does not want it, and the end of it.
await B.go("/app/settings");
await B.until("[...document.querySelectorAll('.check')].some(e=>e.innerText.includes('هوش مصنوعی'))");
await B.ev("[...document.querySelectorAll('.check')].find(e=>e.innerText.includes('هوش مصنوعی')).querySelector('input').click()");
await sl(600);
await B.shot("ai-settings");
await B.go("/app/budgets");
await sl(400);
ok("anybody can turn the helpers off for themselves", sql(`select ai from finely.user_settings where user_id='${guest}'`) === "f" && !(await B.text()).includes("پیشنهاد بودجه"));
await A.go("/app/insights");
await A.click("اتصال");
await A.click("قطع اتصال");
await A.click("برای همه قطع شود");
await A.until("document.querySelector('.connect')");
ok("the admin can take it away from everybody", sql("select count(*) from finely.ai_settings") === "0" && (await call(B, "/ask", "POST", { task: "budgets" })).status === 503);
await A.go("/privacy");
A.close();
B.close();
done();
