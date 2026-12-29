// Without internet the app opens, takes new transactions, counts them, and sends each one once when the line is back.
import { browser, done, ok, sl, sql } from "../lib.mjs";
const A = await browser("offline", 9601, 390);
await A.signup("offline@x.io");
const uid = sql(`select id from auth.users where email='offline@x.io'`);
sql(`update finely.accounts set opening_balance=100000000 where user_id='${uid}' and name='کارت بانکی'`);
const count = () => sql(`select count(*)||'/'||coalesce(sum(amount),0) from finely.transactions where user_id='${uid}'`);
const line = async (offline) => {
  // The service worker has a network of its own, so both are cut.
  await A.s("Network.emulateNetworkConditions", { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await A.worker(`self.__fetch??=self.fetch;self.fetch=${offline ? "()=>Promise.reject(new TypeError('Failed to fetch'))" : "self.__fetch"};1`);
};
await A.s("Network.enable");
await A.go("/app");
await A.until("caches.open('finely-pages').then(c=>c.keys()).then(k=>k.length>=2)", "the pages are kept");
ok("the main pages are kept", (await A.ev("return (await (await caches.open('finely-pages')).keys()).map(r=>new URL(r.url).pathname).sort().join()")) === "/app,/app/transactions");
ok("and hold nothing personal", !(await A.ev("const c=await caches.open('finely-pages');return (await Promise.all((await c.keys()).map(async k=>(await c.match(k)).text()))).join('')")).includes("offline@x.io"));
await A.go("/app/transactions");
await line(true);
await A.go("/app");
await A.until("document.querySelector('.hero-card--daily')", "the overview without internet");
ok("the app opens without internet", true);
await A.until("document.querySelector('.busy')?.innerText.includes('اینترنت نداری')");
const add = async (amount, note) => {
  await A.click("ثبت تراکنش");
  await A.fill("مبلغ", amount);
  await A.fill("یادداشت", note);
  await A.ev("document.querySelector('dialog[open] form').requestSubmit()");
  await A.closed();
};
await add("120000", "نان");
await add("80000", "تاکسی");
await A.until("document.querySelector('.outbox')?.innerText.includes('۲ مورد')");
ok("two wait on the device, none on the server", count() === "0/0", count());
await A.shot("offline");
await A.go("/app/transactions");
await A.until("document.querySelectorAll('.day .row').length===2");
ok("the list shows them as waiting", (await A.text()).includes("در صف ارسال") && (await A.text()).includes("۲۰۰ هزار"));
await A.ev("[...document.querySelectorAll('.day .row')].find(e=>e.innerText.includes('تاکسی')).click()");
await A.fill("مبلغ", "90000");
await A.ev("document.querySelector('dialog[open] form').requestSubmit()");
await A.closed();
await A.until("document.querySelector('.content').innerText.includes('۲۱۰ هزار')");
ok("one that waits can be changed", true);
await add("5000", "اشتباه");
await A.until("document.querySelectorAll('.day .row').length===3");
await A.ev("[...document.querySelectorAll('.day .row')].find(e=>e.innerText.includes('اشتباه')).click()");
await A.click("حذف");
await A.closed();
await A.until("document.querySelectorAll('.day .row').length===2");
ok("and taken back", true);
await line(false);
await A.ev("window.dispatchEvent(new Event('online'))");
await A.until("!document.querySelector('.outbox')", "everything is sent");
await sl(300);
ok("both arrive, with the change", count() === "2/2100000", count());
await A.until("document.querySelectorAll('.day .row').length===2&&!document.querySelector('.content').innerText.includes('در صف')");
ok("and are ordinary transactions now", true);

// The answer gets lost although the server saved it: trying again must not add it twice.
const lost = crypto.randomUUID();
const put = (account) => A.ev(`const uid='${uid}';const row={id:'${lost}',user_id:uid,transaction_type:'expense',amount:70000,occurred_on:'2026-12-20',account_id:'${account}',to_account_id:null,category_id:null,note:'گم‌شده',tags:[]};localStorage.setItem('finely.outbox.'+uid,JSON.stringify([{id:row.id,at:1,rows:[row]}]));window.dispatchEvent(new Event('finely:outbox'))`);
const card = sql(`select id from finely.accounts where user_id='${uid}' and name='کارت بانکی'`);
sql(`insert into finely.transactions(id,user_id,account_id,transaction_type,amount,occurred_on,note) values('${lost}','${uid}','${card}','expense',70000,'2026-12-20','گم‌شده')`);
await put(card);
// The app may send it by itself before the button is there.
await A.ev("[...document.querySelectorAll('.outbox button')].find(b=>b.innerText.trim().startsWith('الان بفرست'))?.click()");
await A.until(`!localStorage.getItem('finely.outbox.${uid}')&&!document.querySelector('.outbox')`);
ok("sending twice adds nothing twice", count() === "3/2170000", count());
// An account that was deleted elsewhere: it is said, and the entry stays until the person decides.
sql(`delete from finely.transactions where id='${lost}'`);
await put(crypto.randomUUID());
await A.until("document.querySelector('.outbox')");
await A.click("الان بفرست");
await A.until("document.querySelector('.outbox.is-error')?.innerText.includes('دیگر نیست')");
ok("a refused one is kept and explained", count() === "2/2100000", count());
A.close();
done();
