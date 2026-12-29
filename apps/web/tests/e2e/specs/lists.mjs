// Bank messages, picking several rows, taking deletions back, and hidden amounts.
import { browser, done, ok, sl, sql } from "../lib.mjs";
const A = await browser("lists", 9511);
await A.signup("lists@x.io");
const uid = sql("select id from auth.users where email='lists@x.io'");
const count = (where = "true") => sql(`select count(*) from finely.transactions where user_id='${uid}' and ${where}`);
const paste = (text) => A.ev(`const e=document.querySelector('dialog[open] .sentence textarea');e.focus();Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,${JSON.stringify(text)});e.dispatchEvent(new Event('input',{bubbles:true}))`);
const field = (label) => `[...document.querySelectorAll('dialog[open] .field')].find(f=>f.firstElementChild.innerText.startsWith('${label}')).querySelector('input,button')`;
const toast = (text) => A.until(`document.querySelector('.toast:popover-open')?.innerText.includes('${text}')`, `toast ${text}`);
const undo = async () => {
  await A.ev("[...document.querySelectorAll('.toast button')].find(b=>b.innerText.includes('برگردان')).click()");
  await A.until("!document.querySelector('.toast')", "toast goes away after undo");
};

await A.ev("const f=window.fetch;window.__sent=[];window.fetch=(...a)=>{window.__sent.push(String(a[0]?.url??a[0])+' '+(a[1]?.body??''));return f(...a)}");
await A.click("ثبت تراکنش");
await paste("حساب1234567890\nواریز1,234,567\nمانده48,300,000\n05/01/20-14:22");
await A.until("document.querySelector('dialog[open] [role=status]')?.innerText.includes('از پیامک خوانده شد')");
ok("message fills type, amount and date", (await A.ev(`return document.querySelector('dialog[open] [aria-pressed=true]').innerText+'|'+${field("مبلغ")}.value+'|'+${field("تاریخ")}.innerText`)) === "درآمد|۱۲۳٬۴۵۷|۲۰ فروردین ۱۴۰۵", await A.ev(`return document.querySelector('dialog[open]').innerText`));
await A.fill("حساب", "نقدی");
await A.click("ثبت تراکنش");
await A.closed();
ok("rounded in the field, exact in the database", sql(`select amount||'/'||occurred_on||'/'||a.name from finely.transactions t join finely.accounts a on a.id=t.account_id where t.user_id='${uid}'`) === "1234567/2026-04-09/نقدی");
await A.click("ثبت تراکنش");
await paste("حساب1234567890\nبرداشت500,000\nمانده47,800,000\n05/01/21-10:00");
await A.until(`${field("حساب")}.innerText.includes('نقدی')`, "the account of this number is remembered");
ok("account remembered", true);
await A.ev("document.querySelector('dialog[open] [aria-label=بستن]').click()");
await A.closed();
await A.click("ثبت تراکنش");
await paste("یک متن معمولی که پیامک نیست");
await A.click("پر کن");
await A.until("document.querySelector('dialog[open] [role=alert]')?.innerText.includes('شبیه پیامک بانک نیست')");
ok("message text never leaves the browser", !(await A.ev("return window.__sent.some(s=>s.includes('48,300,000')||s.includes('1234567890'))")));
await A.ev("document.querySelector('dialog[open] [aria-label=بستن]').click()");

sql(`insert into finely.transactions(user_id,transaction_type,amount,occurred_on,account_id,to_account_id,category_id,note)
 select '${uid}',k,1000000+g*10,current_date-g/3,(select id from finely.accounts where user_id='${uid}' and name='کارت بانکی'),case when k='transfer' then (select id from finely.accounts where user_id='${uid}' and name='نقدی') end,
 case k when 'expense' then (select id from finely.categories where user_id='${uid}' and name='تفریح') when 'income' then (select id from finely.categories where user_id='${uid}' and name='حقوق') end,k||' '||g
 from (select g,(array['expense','expense','income','transfer'])[1+g%4] k from generate_series(0,199) g) x`);
await A.go("/app/transactions");
await A.until("document.querySelectorAll('.day .row').length>=50");
ok("first page only, count and sums of all", (await A.text()).includes("۲۰۱ تراکنش") && (await A.ev("return document.querySelectorAll('.day .row').length")) < 60);
await A.click("نمایش بیشتر");
await A.until("document.querySelectorAll('.day .row').length>=100");
const ids = await A.ev("const s=[...document.querySelectorAll('.day .row')].map(e=>e.innerText);return [s.length,new Set(s).size]");
ok("pages do not overlap", ids[0] === ids[1], ids);
await A.ev("const e=document.querySelector('input[type=search]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'حقوق');e.dispatchEvent(new Event('input',{bubbles:true}))");
await A.until("document.querySelector('.list-summary').innerText.includes('۵۱ تراکنش')", "search by category name");
ok("search looks at category names", true);
await A.ev("const e=document.querySelector('input[type=search]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'100%_*');e.dispatchEvent(new Event('input',{bubbles:true}))");
await A.until("document.body.innerText.includes('چیزی پیدا نشد')");
ok("signs in a search are plain text", true);
await A.click("پاک کردن فیلترها");
await A.until("document.querySelector('.list-summary').innerText.includes('۲۰۱')");

await A.click("انتخاب");
const row = (text) => A.ev(`[...document.querySelectorAll('.day .row')].find(e=>e.querySelector('strong').innerText==='${text}').click()`);
for (const name of ["expense 0", "expense 1", "income 2", "transfer 3"]) await row(name);
await A.until("document.querySelector('.bulk strong').innerText.includes('۴')");
const pick = async (label, option) => {
  await A.ev(`document.querySelector('.bulk [aria-label="${label}"]').click()`);
  await A.until("document.querySelector('.select__list')");
  await A.ev(`[...document.querySelectorAll('.select__list [role=option]')].find(o=>o.innerText.trim().startsWith('${option}')).click()`);
};
await A.shot("bulk");
await pick("دستهٔ تازه", "آموزش");
await toast("۲ تراکنش عوض شد");
ok("only matching rows get the category", sql(`select string_agg(t.note,',' order by t.note) from finely.transactions t join finely.categories c on c.id=t.category_id where t.user_id='${uid}' and c.name='آموزش'`) === "expense 0,expense 1" && (await A.ev("return document.querySelector('.toast').innerText")).includes("۲ مورد"));
await undo();
ok("category change taken back", count(`category_id=(select id from finely.categories where user_id='${uid}' and name='آموزش')`) === "0" && count(`note in ('expense 0','expense 1') and category_id=(select id from finely.categories where user_id='${uid}' and name='تفریح')`) === "2");
await A.click("انتخاب");
for (const name of ["expense 0", "transfer 3"]) await row(name);
await pick("حساب تازه", "نقدی");
await toast("۱ تراکنش عوض شد");
ok("a transfer never ends up inside one account", count("transaction_type='transfer' and account_id=to_account_id") === "0" && count("note='transfer 3' and account_id<>to_account_id") === "1");
const before = sql(`select md5(string_agg(t::text,'|' order by id)) from finely.transactions t where user_id='${uid}'`);
await A.click("انتخاب");
await A.ev("[...document.querySelectorAll('.bulk button')].find(b=>b.innerText.startsWith('همهٔ')).click()");
await A.ev("[...document.querySelectorAll('.bulk button')].find(b=>b.innerText==='حذف').click()");
await toast("تراکنش حذف شد");
ok("many deleted at once", Number(count()) < 160, count());
await undo();
ok("all back exactly as they were", sql(`select md5(string_agg(t::text,'|' order by id)) from finely.transactions t where user_id='${uid}'`) === before);

// A goal takes its payments with it and brings them back.
sql(`with g as (insert into finely.goals(user_id,name,target_amount) values('${uid}','سفر',9000000) returning id) insert into finely.goal_contributions(user_id,goal_id,amount) select '${uid}',id,100+n from g,generate_series(1,3) n`);
await A.go("/app/goals");
await A.click("ویرایش");
await A.click("حذف هدف");
await toast("هدف حذف شد");
ok("goal gone", sql(`select count(*) from finely.goal_contributions where user_id='${uid}'`) === "0");
await undo();
ok("goal back with its payments", sql(`select count(*)||'/'||sum(amount) from finely.goal_contributions where user_id='${uid}'`) === "3/306");
await A.go("/app/accounts");
await A.click("نقدی");
await A.click("حذف حساب");
await toast("حساب حذف شد");
await undo();
ok("account back", sql(`select count(*) from finely.accounts where user_id='${uid}' and archived_at is null`) === "2");

// Hidden amounts are not in the page at all, on any page, also right after loading.
await A.go("/app");
await A.ev("document.querySelector('.eye-toggle').click()");
for (const page of ["/app", "/app/transactions", "/app/accounts", "/app/reports", "/app/goals"]) {
  await A.go(page);
  await A.until("document.querySelector('.money')");
  await sl(1000);
  const left = await A.ev("return [...document.querySelectorAll('.content .money')].filter(e=>!e.classList.contains('is-hidden')).length+'/'+(document.querySelector('.content').innerText.match(/[۰-۹]{1,3}(٬[۰-۹]{3})+|[۰-۹٫]+ (هزار|میلیون|میلیارد)/g)||[]).filter(t=>/[۰-۷۹]/.test(t))");
  ok(`hidden on ${page}`, left === "0/", left);
}
await A.shot("hidden");
await A.ev("document.querySelector('.eye-toggle').click()");
await A.until("!document.querySelector('.money.is-hidden')");
ok("shown again", true);
A.close();
done();
