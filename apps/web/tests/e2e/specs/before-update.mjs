// The app is often deployed before the newest migrations are applied. On that older database every page has to work,
// with the new parts saying they are not ready. Rebuilds the schema, so the runner keeps it for the very end.
import fs from "node:fs";
import path from "node:path";
import { browser, done, ok, sl, sql } from "../lib.mjs";
const folder = path.join(import.meta.dirname, "../../../supabase/migrations");
const FIRST_NEW = "20261226071055";
sql(`set client_min_messages=error; drop schema if exists finely cascade; delete from auth.users;
 do $$ declare p record; begin for p in select policyname from pg_policies where schemaname='storage' loop execute format('drop policy %I on storage.objects', p.policyname); end loop; end $$`);
for (const file of fs.readdirSync(folder).sort()) if (file.endsWith(".sql") && file < FIRST_NEW) sql(fs.readFileSync(path.join(folder, file), "utf8"));
sql("notify pgrst,'reload schema'");
await sl(1500);
const A = await browser("old", 9571);
await A.signup("old@x.io");
const uid = sql("select id from auth.users where email='old@x.io'");
sql(`insert into finely.transactions(user_id,transaction_type,amount,occurred_on,account_id,category_id,note) select '${uid}','expense',1000000+g,current_date-g,(select id from finely.accounts where user_id='${uid}' order by name limit 1),(select id from finely.categories where user_id='${uid}' and category_type='expense' order by name limit 1),'خرج '||g from generate_series(0,69) g`);
for (const page of ["/app", "/app/transactions", "/app/accounts", "/app/categories", "/app/budgets", "/app/reports", "/app/goals", "/app/installments", "/app/investments", "/app/profile"]) {
  await A.go(page);
  await sl(500);
  const text = await A.text();
  ok(`works ${page}`, !/بارگذاری نشد|خطا/.test(text) && text.length > 60, text.slice(0, 300));
}
for (const page of ["/app/recurring", "/app/people", "/app/spaces", "/app/cheques"]) {
  await A.go(page);
  await A.until("document.querySelector('.content').innerText.includes('هنوز فعال نشده')", `${page} explains itself`);
}
ok("new pages explain themselves", true);
await A.go("/app/transactions");
await A.until("document.querySelector('.list-summary')?.innerText.includes('۷۰ تراکنش')");
ok("count and sums without the new functions", true);
await A.ev("const e=document.querySelector('input[type=search]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'خرج 12');e.dispatchEvent(new Event('input',{bubbles:true}))");
await A.until("document.querySelector('.list-summary').innerText.includes('۱ تراکنش')");
ok("search", true);
await A.click("پاک کردن فیلترها");
await A.click("ثبت تراکنش");
await A.fill("مبلغ", "777");
await A.fill("یادداشت", "بی‌جدول");
await A.click("ثبت تراکنش");
await A.closed();
ok("saves", sql("select count(*) from finely.transactions where note='بی‌جدول'") === "1");
await A.go("/app/transactions");
await A.until("document.querySelector('.day .row')");
await A.ev("[...document.querySelectorAll('.day .row')].find(e=>e.innerText.includes('بی‌جدول')).click()");
await A.click("ویرایش");
await A.click("حذف");
await A.until("document.querySelector('.toast')");
await A.ev("[...document.querySelectorAll('.toast button')].find(b=>b.innerText.includes('برگردان')).click()");
await A.until("!document.querySelector('.toast')");
ok("delete and undo", sql("select count(*) from finely.transactions where note='بی‌جدول'") === "1");
await A.go("/app");
await A.click("چیدمان");
await A.ev("document.querySelector('dialog[open] [aria-label=\"پنهان کردن حساب‌ها\"]').click()");
await sl(600);
await A.go("/app");
await A.until("document.querySelector('.overview__side > .card')");
await sl(500);
ok("layout kept on the device", !(await A.ev("return [...document.querySelectorAll('.card h2')].some(h=>h.innerText==='حساب‌ها')")));
await A.go("/app/profile");
await A.ev("window.__b=null;const o=URL.createObjectURL;URL.createObjectURL=b=>{window.__b=b;return o.call(URL,b)}");
await A.click("گرفتن پشتیبان");
await A.until("window.__b");
const file = Buffer.from(await A.ev("return await window.__b.text()")).toString("base64");
await A.ev(`const f=new File([Uint8Array.from(atob('${file}'),c=>c.charCodeAt(0))],'b.json');const t=new DataTransfer();t.items.add(f);const i=document.querySelector('input[type=file][accept*=zip]');i.files=t.files;i.dispatchEvent(new Event('change',{bubbles:true}))`);
await A.click("وارد کن");
await A.until("document.body.innerText.includes('وارد شد.')");
ok("backup and restore", sql(`select count(*) from finely.transactions where user_id='${uid}'`) === "71");
A.close();
done();
