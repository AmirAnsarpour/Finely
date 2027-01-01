// What looks like the real thing: cheques, the booklet of instalments, jars, the colour of the day and the picture of a month.
import fs from "node:fs";
import path from "node:path";
import { browser, done, ok, out, sl, sql } from "../lib.mjs";
const A = await browser("paper", 9583, 390, true);
await A.signup("paper@x.io");
const uid = sql("select id from auth.users where email='paper@x.io'");
sql(`update finely.accounts set opening_balance=300000000,name='بلو' where user_id='${uid}' and name='کارت بانکی';
 insert into finely.cheques(user_id,direction,amount,due_on,party,bank,number,status,settled_on) values('${uid}','paid',124500000,current_date+20,'صاحبخانه','ملت','۸۸۴۲۱۰','open',null),('${uid}','received',70000000,current_date+1,'مشتری','','','open',null),('${uid}','paid',30000000,current_date-9,'فروشگاه','پاسارگاد','','cleared',current_date-9),('${uid}','received',50000000,current_date-3,'علی','تجارت','','bounced',null);
 insert into finely.installments(user_id,name,monthly_amount,total_installments,total_amount,start_on,color) values('${uid}','وام خودرو',12000000,12,144000000,current_date+25,'#257de0'),('${uid}','گوشی',5000000,2,10000000,current_date+26,'#d9502e');
 insert into finely.installment_payments(user_id,installment_id,installment_number,due_on,amount,paid_on) select '${uid}',id,n,current_date,5000000,current_date from finely.installments,generate_series(1,2) n where user_id='${uid}' and name='گوشی';
 insert into finely.goals(user_id,name,target_amount,color,icon) values('${uid}','سفر کیش',100000000,'#1aa37a','plane'),('${uid}','لپ‌تاپ',600000000,'#8b5cf6','laptop');
 insert into finely.goal_contributions(user_id,goal_id,amount) select '${uid}',id,case name when 'لپ‌تاپ' then 210000000 else 85000000 end from finely.goals where user_id='${uid}'`);
const wide = async (what) => ok(`${what} fits the phone`, await A.ev("return document.documentElement.scrollWidth<=innerWidth"));

await A.go("/app/cheques");
await A.until("document.querySelectorAll('.cheque').length===4");
await sl(700);
ok("the one that came back says so", (await A.ev("return [...document.querySelectorAll('.stamp')].map(e=>e.innerText).sort().join()")) === "برگشت خورد,وصول شد");
await wide("cheques"); await A.shot("paper-cheques");

await A.go("/app/installments");
await A.until("document.querySelector('.booklet')");
await sl(700); await wide("booklets"); await A.shot("paper-booklet");
await A.click("پرداخت شد"); await A.click("پرداخت شد");
await A.until("document.querySelector('.leaf.is-torn')");
await sl(560); await A.shot("paper-torn", true);
await A.until("document.querySelector('.content').innerText.includes('قسط ۲:')&&!document.querySelector('.leaf.is-torn')");
ok("a paid page is torn off and the next one is there", await A.ev("return document.querySelectorAll('.booklet__stubs .is-paid').length") === 3);

await A.go("/app/goals");
await A.until("document.querySelectorAll('.vessel').length===2");
await sl(1700); await wide("jars"); await A.shot("paper-goals");
const level = (name) => A.ev(`return parseFloat([...document.querySelectorAll('.goal')].find(e=>e.innerText.includes('${name}')).querySelector('.vessel').style.getPropertyValue('--level'))`);
ok("the jar is as full as the goal", await level("سفر") === 85 && await level("لپ‌تاپ") === 35);
await A.ev("[...document.querySelectorAll('.goal')].find(e=>e.innerText.includes('سفر')).querySelector('button').click()");
const note = () => A.ev("return document.querySelector('.deposit').innerText");
ok("what is missing is said first", (await note()).includes("۱٬۵۰۰٬۰۰۰"), await note());
await A.fill("مبلغ", "2000000"); await A.click("ثبت واریز"); await A.until("document.querySelector('dialog[open] .is-error')");
ok("no more goes in than is missing", sql(`select count(*) from finely.goal_contributions where user_id='${uid}'`) === "2");
await A.fill("مبلغ", "500000"); await A.until("document.querySelector('.deposit').innerText.includes('۱٬۰۰۰٬۰۰۰')", "what is left after it"); await sl(1400); await A.shot("paper-deposit", true);
await A.click("همهٔ باقی‌مانده"); await A.click("ثبت واریز");
await A.until("document.querySelector('dialog[open] .confetti')", "the party");
await sl(900); await A.shot("paper-party", true);
await A.click("عالی"); await A.closed();
ok("reaching a goal is celebrated once", await level("سفر") === 100);
const full = (js) => A.ev(`const g=[...document.querySelectorAll('.goal')].find(e=>e.innerText.includes('سفر'));${js}`);
ok("a full goal takes no more money", await full("return ![...g.querySelectorAll('button')].some(b=>b.innerText.trim()==='واریز')"));
await full("g.querySelector('button').click()"); await A.until("document.querySelector('dialog[open] .history')");
ok("but shows what was put in", await A.ev("return !document.querySelector('dialog[open] form')&&document.querySelectorAll('dialog[open] .history .row').length===2")); await sl(600); await A.shot("paper-full", true);
await A.ev("document.querySelector('dialog[open] [aria-label=بستن]').click()"); await A.closed();

const mood = () => A.ev("return document.querySelector('.hero-card--daily').dataset.mood"); const settled = (value) => A.until(`document.querySelector('.hero-card--daily')?.dataset.mood==='${value}'`, `the card turns ${value}`);
const spend = (amount) => sql(`delete from finely.transactions where user_id='${uid}' and note='ناهار'; insert into finely.transactions(user_id,transaction_type,amount,occurred_on,note,account_id,category_id) values('${uid}','expense',${amount},current_date,'ناهار',(select id from finely.accounts where user_id='${uid}' and name='بلو'),(select id from finely.categories where user_id='${uid}' and name='خوراک و رستوران'))`);
await A.go("/app"); await settled("calm");
const rate = Number(await A.ev("return document.querySelector('.hero__today strong .sr-only').textContent.replace(/[^۰-۹]/g,'').replace(/[۰-۹]/g,d=>d.charCodeAt(0)-1776)")) * 10;
spend(Math.round(rate * .85)); await A.go("/app"); await settled("near"); await sl(1300); await A.shot("paper-near");
spend(Math.round(rate * 1.5)); await A.go("/app"); await settled("over"); await sl(1300); await A.shot("paper-over");
ok("the card takes the colour of the day", await mood() === "over");

await A.ev("[...document.querySelectorAll('.content .row--button')].find(e=>e.innerText.includes('ناهار')).click()");
await A.until("document.querySelector('.details')");
await sl(800); ok("a transaction opens on the card that paid it", (await A.ev("return document.querySelector('.details').innerText")).includes("خوراک")); ok("the sheet is as wide as the phone", await A.ev("return document.querySelector('dialog[open]').offsetWidth===innerWidth")); await A.shot("paper-details", true);
await A.click("ویرایش"); await A.until("document.querySelector('dialog[open] .input--hero')"); ok("and the form is one step away", true);
await A.ev("document.querySelector('dialog[open] [aria-label=بستن]').click()"); await A.closed();

await A.click("چیدمان"); await A.until("document.querySelector('dialog[open] .arrange')"); await A.ev("document.querySelector('dialog[open] [aria-label=\"نشان دادن هدف‌ها\"]').click()"); await A.click("تمام"); await A.closed();
await A.ev("[...document.querySelectorAll('.content .row--button')].find(e=>e.innerText.includes('لپ‌تاپ')).click()"); await A.until("document.querySelector('dialog[open] .deposit')");
await A.fill("مبلغ", "4000000"); await A.click("ثبت واریز"); await A.closed(); await A.until("[...document.querySelectorAll('.content .row--button')].some(e=>e.innerText.includes('لپ‌تاپ')&&e.innerText.includes('۳۵ میلیون'))", "35 million left");
ok("money goes in from the overview too", true);
spend(450000000); await A.go("/app"); await settled("bad"); await sl(1300); await A.shot("paper-bad");
ok("a balance below zero is readable, and said once", await A.ev("const t=document.querySelector('.hero__today'),s=getComputedStyle(t.querySelector('strong'));return s.color==='rgb(255, 255, 255)'&&getComputedStyle(t).backgroundColor==='rgba(0, 0, 0, 0)'&&!document.querySelector('.hero__total')"));
sql(`insert into finely.transactions(user_id,transaction_type,amount,occurred_on,note,account_id,category_id) select '${uid}',k,a,current_date-d,'',(select id from finely.accounts where user_id='${uid}' and name='بلو'),(select id from finely.categories where user_id='${uid}' and name=c) from (values('income',640000000,35,'حقوق'),('expense',180000000,34,'خوراک و رستوران'),('expense',90000000,33,'حمل‌ونقل'),('expense',60000000,32,'سلامت')) v(k,a,d,c)`);
await A.go("/app/reports"); await A.ev("document.querySelector('[aria-label=\"ماه قبل\"]').click()"); await A.click("مرور ماه");
await A.until("document.querySelector('.story strong')");
for (let i = 0; i < 9 && !(await A.ev("return !!document.querySelector('.story__share')")); i++) { await A.click("بعدی"); await sl(300); }
await sl(900); await A.shot("paper-share", true);
const picture = () => A.ev("const c=document.querySelector('.story__share canvas');return c.width+'x'+c.height+'/'+c.toDataURL().length"); const label = () => A.ev("return document.querySelector('.story__share canvas').ariaLabel||document.querySelector('.story__share canvas').getAttribute('aria-label')");
fs.writeFileSync(path.join(out, "paper-picture.png"), Buffer.from((await A.ev("return document.querySelector('.story__share canvas').toDataURL()")).split(",")[1], "base64"));
const bare = await picture(); ok("the month is a picture without amounts", bare.startsWith("1080x1920/") && Number(bare.split("/")[1]) > 50_000 && (await label()).includes("بدون مبلغ"), bare);
await A.ev("document.querySelector('.story__share input').click()"); await sl(900);
ok("amounts come on it only when asked for", await picture() !== bare && !(await label()).includes("بدون مبلغ")); await A.shot("paper-share-amounts", true);
A.close();
const B = await browser("paper-wide", 9584, 1280, false);
await B.login("paper@x.io");
for (const page of ["cheques", "installments", "goals"]) { await B.go(`/app/${page}`); await B.until("document.querySelector('.cheque,.booklet,.goal')"); await sl(1700); await B.shot(`paper-wide-${page}`); }
sql(`update finely.transactions set amount=900000000 where user_id='${uid}' and note='ناهار'`);
await B.go("/app"); await B.until("document.querySelector('[data-mood=bad]')&&document.querySelector('.content .row--button')"); await sl(1500); await B.shot("paper-wide-bad", true);
await B.ev("[...document.querySelectorAll('.content .row--button')].find(e=>e.innerText.includes('ناهار')).click()"); await B.until("document.querySelector('.details')"); await sl(900); await B.shot("paper-wide-details", true); await B.click("ویرایش"); await B.ev("document.querySelector('dialog[open] [aria-label=بستن]').click()"); await B.closed();
sql(`insert into finely.transactions(user_id,transaction_type,amount,occurred_on,note,account_id,to_account_id) select '${uid}','transfer',50000000,current_date,'جابه‌جایی',(select id from finely.accounts where user_id='${uid}' and name='بلو'),(select id from finely.accounts where user_id='${uid}' and name='نقدی')`);
await B.go("/app"); await B.until("[...document.querySelectorAll('.content .row--button')].some(e=>e.innerText.includes('جابه‌جایی'))"); await B.ev("[...document.querySelectorAll('.content .row--button')].find(e=>e.innerText.includes('جابه‌جایی')).click()"); await B.until("document.querySelector('.details__to')"); await sl(700); ok("a transfer shows both cards", true); await B.shot("paper-transfer", true);
B.close();
done();
