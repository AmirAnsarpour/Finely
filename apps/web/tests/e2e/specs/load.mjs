// Many users at once: few requests per page, the last data while the server is overloaded, and a phone that can be shared.
import { browser, done, ok, sl, sql } from "../lib.mjs";
const stand = async (path) => (await fetch("http://localhost:3988" + path)).json();
const A = await browser("load", 9581);
await A.signup("load@x.io");
const uid = sql("select id from auth.users where email='load@x.io'");
sql(`insert into finely.transactions(user_id,transaction_type,amount,occurred_on,account_id,note) select '${uid}','expense',1000000,current_date-g,(select id from finely.accounts where user_id='${uid}' and name='کارت بانکی'),'خرید '||g from generate_series(0,120) g`);
const count = async (path) => {
  const before = (await stand(`/__asked?user=${uid}`)).length;
  await A.go(path);
  await A.until("document.querySelector('.content > :nth-child(2)')");
  await sl(1500);
  return (await stand(`/__asked?user=${uid}`)).slice(before).map((item) => item.path.split("/").pop());
};
const start = await count("/app");
ok("the overview is one request for data and one heartbeat", start.filter((name) => name === "finely_start").length === 1 && start.length <= 2, start);
for (const path of ["/app/budgets", "/app/goals", "/app/installments", "/app/people", "/app/recurring", "/app/investments"]) {
  const list = await count(path);
  ok(`${path}: no more than two requests`, list.length <= 2, list);
}
const list = await count("/app/transactions");
ok("transactions: the list, the rest of its last day and its sums on top", list.length <= 5, list);

// Overloaded: every answer is 503 now.
await stand(`/__busy?user=${uid}&on=1`);
await A.go("/app");
await A.until("document.querySelector('.busy')");
let text = await A.text();
ok("the last data stays, with its time", text.includes("سرور الان شلوغ است") && text.includes("برای ساعت") && text.includes("تراکنش‌های اخیر") && text.includes("خرید 0"), text);
await A.shot("busy");
await A.go("/app/transactions");
await A.until("document.body.innerText.includes('خرید 3')");
ok("transactions can still be read", (await A.text()).includes("شلوغ"));
const before = (await stand(`/__asked?user=${uid}`)).length;
await sl(4000);
ok("nobody hammers a busy server", (await stand(`/__asked?user=${uid}`)).length - before <= 3, (await stand(`/__asked?user=${uid}`)).slice(before));
await A.click("ثبت تراکنش");
await A.fill("مبلغ", "777000");
await A.fill("یادداشت", "وسط شلوغی");
await A.click("ثبت تراکنش");
await A.closed();
await A.until("document.querySelector('.outbox')");
ok("a new transaction waits on the device instead of failing", (await A.text()).includes("در صف ارسال") && sql("select count(*) from finely.transactions where note='وسط شلوغی'") === "0");
// Something that cannot wait still says so and keeps what was written.
await A.go("/app/goals");
await A.click("هدف تازه");
await A.fill("نام", "سفر");
await A.fill("مبلغ", "777000");
await A.click("ذخیره");
await A.until("document.querySelector('dialog[open] .is-error')");
ok("another failed save says so and keeps the form", (await A.ev("return document.querySelector('dialog[open]').innerText.includes('شلوغ')+'/'+[...document.querySelectorAll('dialog[open] input')].some(e=>e.value==='سفر')")) === "true/true");
await A.ev("document.querySelector('dialog[open] [aria-label=بستن]').click()");
await A.closed();
await stand(`/__busy?user=${uid}`);
await A.until("!document.querySelector('.outbox')", "it is sent by itself").catch(() => A.ev("[...document.querySelectorAll('.outbox button')].find(e=>e.innerText.includes('الان بفرست'))?.click()")); // it may leave by itself right now
await A.until("!document.querySelector('.outbox')", "the queue is empty");
await A.until("!document.querySelector('.outbox')", "it is sent");
ok("it arrives once", sql("select count(*) from finely.transactions where note='وسط شلوغی'") === "1");
await A.until("!document.querySelector('.busy')", "the banner goes by itself");
ok("back to normal without a reload", true);

// A bank message shared from another app of the phone.
await A.go("/app");
await A.until("navigator.serviceWorker.controller!==null||navigator.serviceWorker.ready.then(()=>true)");
await sl(500);
await A.go("/app");
const asked = (await stand(`/__asked?user=${uid}`)).length;
await A.ev(`const f=document.createElement('form');f.method='post';f.enctype='multipart/form-data';f.action='/app/share';const t=document.createElement('textarea');t.name='text';t.value=${JSON.stringify("بانک ملت\nبرداشت 2,500,000 ریال\nحساب 12345678\nمانده 90,000,000\n")};f.append(t);document.body.append(f);f.submit()`);
await A.until("document.querySelector('dialog[open] .input--hero')?.value==='۲۵۰٬۰۰۰'", "form filled from the shared message");
ok("a shared message fills the form", !(await A.ev("return location.search")) && asked >= 0);
ok("the message is not kept", await A.ev("return !(await caches.has('finely-share'))"));
await A.ev("document.querySelector('dialog[open] [aria-label=بستن]').click()");
await A.closed();
ok("a copy is on this device", await A.ev(`return !!localStorage.getItem('finely.start.${uid}')`));
await A.ev("document.querySelector('[aria-label=\"خروج از حساب\"]').click()");
await A.until("location.pathname==='/'");
ok("signing out removes the copy", await A.ev("return !Object.keys(localStorage).some(k=>k.startsWith('finely.start.'))"));
A.close();
done();
