// One number for today, "can I buy this", and catching up after days without writing anything down.
import { browser, done, ok, sl, sql } from "../lib.mjs";
const A = await browser("daily", 9561);
const email = "day@x.io";
await A.go("/signup");
await A.ev(`document.querySelector('[name=email]').value='${email}';document.querySelector('[name=password]').value='password1';document.querySelector('form').requestSubmit()`);
await A.until("location.pathname==='/onboarding'");
await A.fill("چه صدایت", "مینا");
await A.fill("الان چقدر پول", "10000000");
await A.fill("حقوق ماهانه", "30000000");
await A.click("انتخاب کن");
await A.until("document.querySelector('.calendar')");
await A.shot("onboarding");
await A.ev("document.querySelector('.calendar .button').click()"); // today: moved to a known day below
await A.click("شروع کن");
await A.until("location.pathname==='/app'&&document.querySelector('.hero-card--daily')");
const uid = sql(`select id from auth.users where email='${email}'`);
ok("the first page asks for a balance and a salary", sql(`select (select opening_balance from finely.accounts where user_id='${uid}' and name='کارت بانکی')||'/'||(select amount||'/'||auto from finely.recurring_transactions where user_id='${uid}')`) === "100000000/300000000/false");
sql(`update finely.recurring_transactions set start_on=current_date+10,next_on=current_date+10 where user_id='${uid}'`);
await A.go("/app");
await A.until("document.querySelector('.hero__today strong .sr-only')");
const number = () => A.ev("return document.querySelector('.hero__today strong .sr-only').textContent.replace(/[^۰-۹]/g,'').replace(/[۰-۹]/g,d=>d.charCodeAt(0)-1776)");
// 10 million over ten days, or 40 million over the time to the second salary, whichever is less.
const fair = Math.round(Math.min(10_000_000 / 10, 1e12));
ok("one number for today", Math.abs(Number(await number()) - fair) <= 100_000 && Number(await number()) > 0, await number());
const first = Number(await number());
await A.shot("daily");
await A.click("ثبت تراکنش");
await A.fill("مبلغ", "200000");
await A.click("ثبت تراکنش");
await A.closed();
await A.until(`document.querySelector('.hero__today strong .sr-only').textContent.replace(/[^۰-۹]/g,'').replace(/[۰-۹]/g,d=>d.charCodeAt(0)-1776)==='${first - 200000}'`, "today's number falls by what was spent");
ok("spending lowers it by exactly that much", true);

await A.click("این را بخرم؟");
const ask = async (price) => {
  await A.fill("قیمتش", price);
  await sl(150);
  return A.ev("return document.querySelector('.verdict').innerText.replace(/\\s+/g,' ')");
};
let answer = await ask("1000000");
ok("small: yes, and what is left per day", answer.startsWith("بله") && answer.includes("به‌جای روزی"), answer);
answer = await ask("15000000");
ok("bigger than the money: not now, but later", answer.startsWith("الان نه") && answer.includes("به بعد جا می‌شود") && answer.includes("روز از حقوقت"), answer);
await A.shot("buy");
await A.click("باشه");
await A.closed();

await A.click("موجودی واقعی");
await A.fill("آخرین پیامک", "بانک ملت\nبرداشت 500,000\nکارت 6037*4321\nمانده 80,000,000");
await A.until("document.querySelector('dialog[open]').innerText.includes('برای کدام حساب')");
await A.click("کارت بانکی");
await A.until("document.querySelector('dialog[open]').innerText.includes('خرج ثبت‌نشده')");
await A.shot("catch-up");
await A.click("درستش کن");
await A.closed();
await A.until("document.querySelector('.toast')");
ok("days of silence become one entry", sql(`select amount||'/'||note||'/'||tags[1] from finely.transactions where user_id='${uid}' and note like 'خرج‌های%'`) === "18000000/خرج‌های ثبت‌نشده/ثبت‌نشده", sql(`select amount,note from finely.transactions where user_id='${uid}'`));
await A.until("document.querySelector('.hero-card').innerText.includes('۸٬۰۰۰٬۰۰۰')");
ok("today does not look like a spree", !(await A.text()).includes("سهم امروزت تمام شد"));
await A.ev("[...document.querySelectorAll('.toast button')].find(b=>b.innerText.includes('برگردان')).click()");
await A.until("document.querySelector('.hero-card').innerText.includes('۹٬۸۰۰٬۰۰۰')");
ok("and can be taken back", true);

// The next message is recognised, and brings the forgotten spending with it.
await A.click("ثبت تراکنش");
const { today } = { today: await A.ev("return new Intl.DateTimeFormat('en-US-u-ca-persian-nu-latn',{year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).filter(p=>['year','month','day'].includes(p.type)).map(p=>p.value)") };
const [month, dayOf, year] = today;
await A.ev(`const e=document.querySelector('dialog[open] textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,${JSON.stringify(`بانک ملت\nبرداشت 3,000,000\nکارت 6037*4321\nمانده 90,000,000\n${year}/${month}/${dayOf}`)});e.dispatchEvent(new Event('input',{bubbles:true}))`);
await A.until("document.querySelector('dialog[open]').innerText.includes('دیگر هم ثبت نشده')");
await A.shot("sms-gap");
await A.click("ثبت تراکنش");
await A.closed();
ok("one message settles the account", sql(`select string_agg(amount::text,',' order by amount) from finely.transactions where user_id='${uid}'`) === "2000000,3000000,5000000", sql(`select string_agg(amount::text,',' order by amount) from finely.transactions where user_id='${uid}'`));

await A.click("کنار بگذار");
await A.fill("چقدر خرج نشود", "8500000");
await A.click("همیشه");
await A.ev("document.querySelector('dialog[open] form').requestSubmit()");
await A.closed();
await sl(400);
ok("savings are kept out", sql(`select reserve from finely.user_settings where user_id='${uid}'`) === "85000000" && Number(await number()) < first / 2, await number());
sql(`insert into finely.installments(user_id,name,monthly_amount,total_installments,total_amount,start_on) values('${uid}','وام',50000000,12,600000000,current_date+3)`);
await A.go("/app");
await A.until("document.querySelector('.hero-card--daily').innerText.includes('کم داری')");
ok("a coming shortage names its reason", (await A.text()).includes("«قسط وام»"), (await A.text()).slice(0, 400));
await A.shot("short");
A.close();

const C = await browser("daily-new", 9563);
await C.signup("nothing@x.io");
await C.click("ثبت تراکنش");
await C.fill("مبلغ", "50000");
await C.click("ثبت تراکنش");
await C.closed();
await C.until("document.querySelector('.hero-card--daily').innerText.includes('موجودی ثبت‌شده‌ات منفی است')");
ok("someone who never wrote a balance is asked for it, not scared", !(await C.text()).includes("کم داری"));
C.close();
const B = await browser("daily-phone", 9562, 390, true);
await B.login(email);
await B.go("/app");
await B.until("document.querySelector('.hero-card--daily')");
await B.shot("daily-phone");
await B.go("/privacy");
await B.shot("privacy-phone");
await B.go("/");
await B.shot("landing-phone");
B.close();
done();
