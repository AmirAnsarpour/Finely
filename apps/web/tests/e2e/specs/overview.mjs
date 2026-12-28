// The overview: own layout, forecast, net worth over time and the review of a month.
import { browser, done, ok, sl, sql } from "../lib.mjs";
const A = await browser("overview", 9541);
await A.signup("over@x.io");
const uid = sql("select id from auth.users where email='over@x.io'");
sql(`insert into finely.transactions(user_id,transaction_type,amount,occurred_on,account_id,category_id,note)
 select '${uid}',k,case k when 'income' then 300000000 else 2000000+g*7919%5000000 end,current_date-g,(select id from finely.accounts where user_id='${uid}' and name='کارت بانکی'),(select id from finely.categories where user_id='${uid}' and category_type=k order by (g+sort_order)%9 limit 1),'مورد '||g from (select g,case when g%30=2 then 'income' else 'expense' end k from generate_series(0,150) g) x;
 insert into finely.installments(user_id,name,monthly_amount,total_installments,total_amount,start_on) values('${uid}','وام خودرو',60000000,12,720000000,current_date+4);
 insert into finely.recurring_transactions(user_id,transaction_type,amount,account_id,note,frequency,calendar_type,start_on,next_on,auto) values('${uid}','income',400000000,(select id from finely.accounts where user_id='${uid}' limit 1),'حقوق','monthly','jalali',current_date+6,current_date+6,true);
 insert into finely.goals(user_id,name,target_amount) values('${uid}','لپ‌تاپ',900000000)`);
await A.go("/app");
await A.until("document.body.innerText.includes('پیش‌بینی موجودی')&&document.body.innerText.includes('روند دارایی خالص')");
await A.until("document.querySelectorAll('.content .chart__line').length>=3", "three line charts");
let text = await A.text();
ok("forecast names what is coming", text.includes("قسط وام خودرو") && text.includes("حقوق"), text);
await A.shot("overview");
const total = sql(`select sum(case transaction_type when 'income' then amount else -amount end)-60000000+400000000 from finely.transactions where user_id='${uid}'`);
const table = await A.ev("const f=[...document.querySelectorAll('.card')].find(c=>c.querySelector('h2')?.innerText==='پیش‌بینی موجودی');return [...f.querySelectorAll('tbody tr')].map(r=>r.textContent)");
const wanted = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 0 }).format(Number(total) / 10);
ok("forecast ends at balance plus what is known", table.some((line) => line.includes(wanted)), `${wanted} | ${table.slice(-2)}`);
const worth = await A.ev("const f=[...document.querySelectorAll('.card')].find(c=>c.querySelector('h2')?.innerText==='روند دارایی خالص');return [f.querySelector('tbody tr:last-child td:last-child').textContent,document.querySelector('.networth strong .sr-only').textContent]");
ok("net worth line ends at today's net worth", worth[0].replace("−", "").trim() === worth[1].replace("−", "").replace("تومان", "").trim(), worth);

const cards = () => A.ev("return [...document.querySelectorAll('.overview__main > .card, .overview__side > .card')].map(c=>c.querySelector('h2')?.innerText)");
await A.click("چیدمان");
await A.ev("document.querySelector('dialog[open] [aria-label=\"پنهان کردن حساب‌ها\"]').click()");
await A.ev("document.querySelector('dialog[open] [aria-label=\"نشان دادن هدف‌ها\"]').click()");
for (let i = 0; i < 8; i++) await A.ev("document.querySelector('dialog[open] [aria-label=\"بالاتر بردن تراکنش‌های اخیر\"]:not(:disabled)')?.click()");
await A.shot("arrange");
await A.click("تمام");
await A.closed();
const check = async (when) => { const list = await cards(); ok(`${when}: moved, hidden and shown`, list.indexOf("تراکنش‌های اخیر") < list.indexOf("پیش‌بینی موجودی") && !list.includes("حساب‌ها") && list.includes("هدف‌ها"), list); };
await check("at once");
await sl(600);
await A.go("/app");
await A.until("document.body.innerText.includes('لپ‌تاپ')");
await check("after loading again");
ok("saved in the account", sql(`select dashboard->'main'->>0 from finely.user_settings where user_id='${uid}'`) === "recent");
await A.click("چیدمان");
await A.click("برگشت به حالت اول");
await A.click("تمام");
await sl(500);
ok("back to the standard layout", sql(`select dashboard is null from finely.user_settings where user_id='${uid}'`) === "t" && (await cards()).includes("حساب‌ها"));

await A.go("/app/reports");
await A.ev("document.querySelector('[aria-label=\"ماه قبل\"]').click()");
await A.click("مرور ماه");
await A.until("document.querySelector('.story strong')");
const seen = [];
for (let i = 0; i < 9 && (await A.ev("return !!document.querySelector('dialog:modal .story')")); i++) {
  seen.push(await A.ev("return document.querySelector('.story__slide').innerText.replace(/\\s+/g,' ')"));
  // Made in the page: headless Chrome does not always pass on keys sent from outside.
  await A.ev("document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}))");
  await sl(400);
}
ok("review walks through with the arrow key and closes", seen.length >= 5 && new Set(seen).size === seen.length && !(await A.ev("return !!document.querySelector('dialog[open]')")), seen);
await A.click("مرور ماه");
await A.until("document.querySelector('dialog:modal .story strong')");
await sl(500);
await A.shot("review");
A.close();
done();
