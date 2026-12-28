import { browser, sql, ok, done, sl, base } from "../lib.mjs";
const x = "(select id from auth.users where email='r@x.io')";
const q = (s) => sql(s.replaceAll("$U", x));
sql("delete from auth.users where email in ('r@x.io','r2@x.io')");
const A = await browser("r", 9401);
await A.go("/signup");
await A.ev("document.querySelector('[name=email]').value='r@x.io';document.querySelector('[name=password]').value='password1';document.querySelector('form').requestSubmit()");
await A.until("location.pathname==='/onboarding'");
await A.fill("چه صدایت", "کاربر");
await A.click("شروع کن");
await A.until("location.pathname==='/app'&&document.querySelector('.hero-card')");
const acc = (n) => `(select id from finely.accounts where user_id=$U and name='${n}')`,
  cat = (n) => `(select id from finely.categories where user_id=$U and name='${n}')`;
const back = async () => {
  await A.ev("document.dispatchEvent(new Event('visibilitychange'))");
  await sl(900);
};
const n = (note) => +q(`select count(*) from finely.transactions where user_id=$U and note='${note}'`);
// logo: hover then leave half way
await sl(1500);
const probe = await A.ev(`const l=document.querySelector('.brand');const p=[...l.querySelectorAll('.mark path')];const log=[];const run=()=>p[0].getAnimations().filter(a=>a.playState==='running');
 l.dispatchEvent(new PointerEvent('pointerover',{bubbles:true}));await new Promise(r=>setTimeout(r,150));const a=run()[0];const t1=a?.currentTime;const names=p.flatMap(e=>e.getAnimations().filter(a=>a.playState==='running').map(a=>a.animationName??'script'));
 l.dispatchEvent(new PointerEvent('pointerout',{bubbles:true,relatedTarget:document.body}));await new Promise(r=>setTimeout(r,150));const t2=a?.currentTime,same=run()[0]===a,op=getComputedStyle(p[0]).opacity;
 l.dispatchEvent(new PointerEvent('pointerover',{bubbles:true}));await new Promise(r=>setTimeout(r,30));const one=run().length;await new Promise(r=>setTimeout(r,900));return {t1,t2,same,op,one,names,left:run().length,tr:getComputedStyle(p[0]).transform}`);
ok(
  "logo: leaving does not restart, finishes, no stacking",
  probe.t2 > probe.t1 && probe.same && probe.op === "1" && probe.one === 1 && probe.left === 0 && probe.names.every((v) => v === "script") && probe.tr === "none",
  JSON.stringify(probe),
);
// a real pointer
await A.s("Input.dispatchMouseEvent", { type: "mouseMoved", x: 1200, y: 60 });
await A.s("Input.dispatchMouseEvent", { type: "mouseMoved", x: 0, y: 0 });
// create monthly from the transaction dialog
await A.go("/app/transactions");
await A.click("ثبت تراکنش");
await A.until("[...document.querySelectorAll('dialog .field')].some(f=>f.innerText.startsWith('تکرار'))");
await A.fill("مبلغ", "5000000");
await A.fill("یادداشت", "اجاره");
await A.fill("تکرار", "monthly");
ok("next date is shown", (await A.ev("return document.querySelector('dialog').innerText")).includes("نوبت بعدی:"));
await A.click("ثبت تراکنش");
await A.closed();
ok(
  "repeat: one transaction and one rule",
  n("اجاره") === 1 && q("select frequency||auto||(start_on=current_date)||(next_on>current_date+27) from finely.recurring_transactions where user_id=$U and note='اجاره'") === "monthlytruetruetrue",
  q("select * from finely.recurring_transactions where user_id=$U"),
);
ok("the transaction knows its rule", q("select count(*) from finely.transactions where user_id=$U and recurring_id is not null and recurring_on=occurred_on") === "1");
// anchor on Jalali 31st: 1405/01/31..: 2026-04-20 ; next occurrences 31 Ordibehesht .. 31 Shahrivar, 30 Mehr .. 30 Bahman
q(
  `insert into finely.recurring_transactions(user_id,transaction_type,amount,account_id,category_id,note,tags,frequency,calendar_type,start_on,next_on) values($U,'expense',900000,${acc("کارت بانکی")},${cat("خانه و اجاره")},'سی‌ویکم','{خانه}','monthly','jalali','2026-04-20','2026-04-20')`,
);
await A.go("/app/recurring");
await A.until("document.querySelector('.hero-card')");
await sl(1200);
const got = q("select string_agg(occurred_on::text,' ' order by occurred_on) from finely.transactions where user_id=$U and note='سی‌ویکم'");
ok("catch-up: every missed month, no drift", got === "2026-04-20 2026-05-21 2026-06-21 2026-07-22 2026-08-22 2026-09-22 2026-10-22 2026-11-21 2026-12-21", got);
ok("tags and category copied", q("select distinct tags[1]||(category_id=" + cat("خانه و اجاره") + ") from finely.transactions where user_id=$U and note='سی‌ویکم'") === "خانهtrue");
// deleted row does not come back, rewound pointer does not duplicate
q("delete from finely.transactions where user_id=$U and note='سی‌ویکم' and occurred_on='2026-08-22'");
await A.go("/app");
await sl(1000);
ok("a deleted occurrence stays deleted", n("سی‌ویکم") === 8, n("سی‌ویکم"));
q("update finely.recurring_transactions set next_on='2026-10-22' where user_id=$U and note='سی‌ویکم'");
await A.go("/app");
await sl(1000);
ok("interrupted run repeats without duplicates", n("سی‌ویکم") === 8 && q("select next_on>current_date from finely.recurring_transactions where user_id=$U and note='سی‌ویکم'") === "t", n("سی‌ویکم"));
// two tabs at once
const B = await browser("r2", 9402);
await B.login("r@x.io");
await B.until("location.pathname==='/app'");
q(`insert into finely.recurring_transactions(user_id,transaction_type,amount,account_id,note,frequency,start_on,next_on) values($U,'income',70000,${acc("نقدی")},'دوتب','weekly',current_date-70,current_date-70)`);
await Promise.all([A.go("/app"), B.go("/app")]);
await sl(1500);
ok("two tabs: 11 weekly rows, not 22", n("دوتب") === 11, n("دوتب"));
B.close();
// ask first, through the form
await A.go("/app/recurring");
await A.click("مورد تازه");
await A.fill("مبلغ", "300000");
await A.fill("عنوان", "قبض برق");
await A.click("اول از من بپرس");
await A.click("ذخیره");
await A.closed();
await A.until("document.querySelector('.row--pending')");
ok("ask: nothing recorded yet", n("قبض برق") === 0);
ok("sidebar badge", (await A.ev("return document.querySelector('.sidebar a[href=\"/app/recurring\"] .count')?.innerText")) === "۱");
await A.go("/app");
await A.until("document.querySelector('.row--pending')");
await A.click("ثبت"); // first button starting with ثبت is add
ok("overview shows it", (await A.text()).includes("منتظر تأیید تو"));
await A.ev("document.querySelector('dialog[open] [aria-label=بستن]')?.click()");
await A.closed();
await A.ev("document.querySelector('.row--pending .button--soft').click()");
await A.until("document.querySelector('dialog[open] .input--hero')");
ok("confirm dialog is filled", (await A.ev("return document.querySelector('dialog .input--hero').value")) === "۳۰۰٬۰۰۰", await A.ev("return document.querySelector('dialog .input--hero').value"));
await A.fill("مبلغ", "412000");
await A.click("ثبت تراکنش");
await A.until("!document.querySelector('dialog[open]')");
await sl(500);
ok(
  "confirmed with the changed amount",
  q("select amount from finely.transactions where user_id=$U and note='قبض برق'") === "4120000" &&
    q("select amount||'/'||(next_on>current_date) from finely.recurring_transactions where user_id=$U and note='قبض برق'") === "3000000/true",
);
ok("gone from the overview", !(await A.text()).includes("منتظر تأیید تو"));
// skip with several waiting
q("update finely.recurring_transactions set start_on=current_date-21,next_on=current_date-21,frequency='weekly' where user_id=$U and note='قبض برق'");
await A.go("/app/recurring");
await A.until("document.querySelector('.row--pending')");
ok("count of waiting", (await A.text()).includes("۴ نوبت مانده"), await A.text());
await A.click("رد کن");
await sl(600);
ok("skip moves one on", q("select next_on=current_date-14 from finely.recurring_transactions where user_id=$U and note='قبض برق'") === "t" && n("قبض برق") === 1);
// pause / resume
const edit = async (t) => {
  await A.until(`[...document.querySelectorAll('.row--button')].some(b=>b.innerText.includes('${t}'))`);
  await A.ev(`[...document.querySelectorAll('.row--button')].find(b=>b.innerText.includes('${t}')).click()`);
  await A.until("document.querySelector('dialog[open]')");
};
await edit("قبض برق");
await A.click("توقف موقت");
await A.closed();
await sl(400);
ok("paused leaves the waiting list", !(await A.text()).includes("منتظر تأیید تو") && (await A.text()).includes("متوقف"));
await edit("قبض برق");
await A.click("ادامه بده");
await A.closed();
ok(
  "resume starts from today",
  q("select next_on=current_date and not paused from finely.recurring_transactions where user_id=$U and note='قبض برق'") === "t",
  q("select next_on from finely.recurring_transactions where note='قبض برق'"),
);
// edit amount keeps anchor; change frequency re-anchors
await edit("سی‌ویکم");
await A.fill("مبلغ", "95000");
await A.click("ذخیره");
await A.closed();
ok("editing the amount keeps the start", q("select start_on||'/'||amount from finely.recurring_transactions where user_id=$U and note='سی‌ویکم'") === "2026-04-20/950000");
await edit("سی‌ویکم");
await A.fill("تکرار", "yearly");
await A.click("ذخیره");
await A.closed();
ok("changing the rhythm starts anew", q("select start_on=next_on and frequency='yearly' from finely.recurring_transactions where user_id=$U and note='سی‌ویکم'") === "t");
// archived account
q(`update finely.accounts set archived_at=now() where id=${acc("نقدی")}`);
q("update finely.recurring_transactions set next_on=current_date where user_id=$U and note='دوتب'");
await A.go("/app/recurring");
await sl(1000);
ok("archived account: asks instead", n("دوتب") === 11 && (await A.text()).includes("حسابش دیگر فعال نیست"), await A.text());
await A.ev("[...document.querySelectorAll('.row--pending')].find(r=>r.innerText.includes('دوتب')).querySelector('.button--soft').click()");
await A.until("document.querySelector('dialog[open]')");
await A.click("ثبت تراکنش");
await A.until("document.querySelector('dialog .message.is-error')");
await A.fill("حساب", "کارت بانکی");
await A.click("ثبت تراکنش");
await A.closed();
ok("recorded on another account (already-recorded day stays single)", n("دوتب") === 11);
q(`update finely.accounts set archived_at=null where id=${acc("نقدی")}`);
// end date & too old
q(
  `insert into finely.recurring_transactions(user_id,transaction_type,amount,account_id,note,frequency,start_on,next_on,end_on) values($U,'expense',1000,${acc("نقدی")},'تمام','weekly',current_date-30,current_date-30,current_date-10)`,
);
await A.go("/app/recurring");
await sl(1000);
ok("stops at the end date", n("تمام") === 3 && (await A.text()).includes("تمام شده"), n("تمام"));
// delete
await edit("تمام");
await A.click("حذف");
await A.closed();
ok("deleting a rule keeps its transactions", n("تمام") === 3 && q("select count(*) from finely.transactions where user_id=$U and note='تمام' and recurring_id is null") === "3");
// failure in the middle of dialog-create: retry adds nothing twice
await A.go("/app/transactions");
await A.click("ثبت تراکنش");
await A.until("[...document.querySelectorAll('dialog .field')].some(f=>f.innerText.startsWith('تکرار'))");
await A.fill("مبلغ", "1000");
await A.fill("یادداشت", "قطعی");
await A.fill("تکرار", "weekly");
await A.ev("window.__f=window.fetch;window.fetch=(u,o)=>String(u?.url??u).includes('/transactions?')&&(o?.method==='POST')?window.__f(u,o).then(()=>{throw new TypeError('Failed to fetch')}):window.__f(u,o)");
await A.click("ثبت تراکنش");
await A.until("document.querySelector('dialog .message.is-error')");
await A.ev("window.fetch=window.__f");
await A.click("ثبت تراکنش");
await A.closed();
ok("retry after a lost answer: still one", n("قطعی") === 1 && q("select count(*) from finely.recurring_transactions where user_id=$U and note='قطعی'") === "1", n("قطعی"));
// RLS
sql("select 1");
const other = await browser("r3", 9403);
await other.go("/signup");
await other.ev("document.querySelector('[name=email]').value='r2@x.io';document.querySelector('[name=password]').value='password1';document.querySelector('form').requestSubmit()");
await other.until("location.pathname==='/onboarding'");
await other.fill("چه صدایت", "ب");
await other.click("شروع کن");
await other.until("location.pathname==='/app'&&document.querySelector('.hero-card')");
await other.go("/app/recurring");
ok("another user sees none", (await other.text()).includes("چیزی تکرار نمی‌شود"));
// backup round trip
await A.go("/app/settings");
await A.ev("window.__b=null;const o=URL.createObjectURL;URL.createObjectURL=b=>{window.__b=b;return o.call(URL,b)}");
await A.click("گرفتن پشتیبان");
await A.until("window.__b");
const dump = await A.ev("return await window.__b.text()");
const J = JSON.parse(dump);
const rules = J.tables.recurring_transactions.length;
ok("backup holds the rules", rules === +q("select count(*) from finely.recurring_transactions where user_id=$U") && rules > 3, rules);
const put = async (B, t) => {
  const b = Buffer.from(t).toString("base64");
  await B.ev(
    `const f=new File([Uint8Array.from(atob('${b}'),c=>c.charCodeAt(0))],'b.json');const d=new DataTransfer();d.items.add(f);const i=document.querySelector('input[type=file][accept*=zip]');i.files=d.files;i.dispatchEvent(new Event('change',{bubbles:true}))`,
  );
  await B.click("وارد کن");
  await B.until("document.body.innerText.includes('وارد شد.')");
};
const total = () => q("select count(*) from finely.transactions where user_id=$U");
const t0 = total();
const old = JSON.parse(dump);
delete old.tables.recurring_transactions;
old.tables.transactions.forEach((r) => {
  delete r.recurring_id;
  delete r.recurring_on;
});
await put(A, JSON.stringify(old));
ok("old backup without the table still restores", total() === t0);
await A.go("/app/settings");
q("update finely.transactions set id=gen_random_uuid() where user_id=$U and recurring_id is not null");
await put(A, dump);
ok("restore onto rows with other ids: nothing doubled", total() === t0, total() + " " + t0);
await other.go("/app/settings");
await put(other, dump);
await other.go("/app/settings");
await put(other, dump);
const y = "(select id from auth.users where email='r2@x.io')";
ok(
  "restore into another account, twice",
  sql(`select count(*) from finely.recurring_transactions where user_id=${y}`) === String(rules) &&
    sql(`select count(*) from finely.transactions where user_id=${y}`) === t0 &&
    sql(`select count(*) from finely.transactions t join finely.recurring_transactions r on r.id=t.recurring_id where t.user_id=${y} and r.user_id<>t.user_id`) === "0",
);
other.close();
// reminders
q("delete from finely.recurring_transactions where user_id=$U");
q(
  "insert into finely.installments(user_id,name,monthly_amount,total_installments,total_amount,start_on,color) values($U,'وام؛ مسکن, بانک',25000000,12,300000000,current_date+2,'#257de0'),($U,'دور',1000000,5,5000000,current_date+25,'#257de0')",
);
await A.s("Browser.grantPermissions", { origin: base, permissions: ["notifications"] });
await A.go("/app/installments");
await A.click("یادآور");
await A.until("document.querySelector('dialog .option')");
await A.ev("window.__b=null;const o=URL.createObjectURL;URL.createObjectURL=b=>{window.__b=b;return o.call(URL,b)}");
await A.click("گرفتن فایل تقویم");
await A.until("window.__b");
const ics = await A.ev("return await window.__b.text()");
const lines = ics.split("\r\n");
ok(
  "calendar file: 17 events, folded, escaped, alarm 3 days before",
  ics.match(/BEGIN:VEVENT/g).length === 17 &&
    lines.every((l) => Buffer.byteLength(l) <= 75) &&
    ics.replace(/\r\n /g, "").includes("مسکن\\, بانک") &&
    ics.includes("TRIGGER:-PT63H") &&
    new Set(ics.replace(/\r\n /g, "").match(/UID:.*/g)).size === 17,
  ics.slice(0, 900),
);
(await import("node:fs")).writeFileSync("rec.ics", ics);
await A.ev("PushManager.prototype.subscribe=()=>Promise.reject(Error('no push service'))"); // tested in push.mjs
await A.click("روشن کن");
const notes = "(await (await navigator.serviceWorker.getRegistration())?.getNotifications())?.map(n=>n.title+' | '+n.body)";
await A.until("document.querySelector('dialog .chip')?.innerText==='روشن'");
await sl(500);
const shown = await A.ev(`return ${notes}`);
ok("reminder lists the close one only", shown?.length === 1 && shown[0].includes("وام") && !shown[0].includes("دور") && shown[0].includes("۲ روز دیگر"), JSON.stringify(shown));
await A.ev("for(const n of await (await navigator.serviceWorker.getRegistration()).getNotifications())n.close()");
await A.go("/app");
await sl(900);
await back();
ok("not again the same day", (await A.ev(`return ${notes}`)).length === 0);
await A.ev("const k=Object.keys(localStorage).find(k=>k.startsWith('finely.reminders'));const v=JSON.parse(localStorage[k]);v.shown='2020-01-01';localStorage[k]=JSON.stringify(v)");
await A.go("/app");
await sl(1200);
ok("again on a new day", (await A.ev(`return ${notes}`)).length === 1);
await A.go("/app/installments");
await A.click("یادآور");
await A.click("خاموش کن");
await sl(500);
ok("turning off", await A.ev("return !Object.keys(localStorage).some(k=>k.startsWith('finely.reminders'))"));
A.close();
done();
