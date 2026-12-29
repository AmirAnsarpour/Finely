// What only a phone has: the plus in the bar, the sheet with everything else, folded filters and windows that are pulled down.
import { browser, done, ok, sl, sql } from "../lib.mjs";
const A = await browser("phone-ui", 9611, 360);
await A.signup("phone@x.io", "سارا");
const wide = async (name) => ok(`${name} fits`, await A.ev("return document.documentElement.scrollWidth<=innerWidth"));
// Headless Chrome often swallows its own made-up touches, so the page gets the events directly. The real thing was tried on an Android emulator.
const pull = async (by) => { await sl(350); await A.ev(`Element.prototype.setPointerCapture=()=>{};const head=document.querySelector('dialog[open] header');const send=(type,y)=>head.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerType:'touch',pointerId:7,clientX:180,clientY:y}));send('pointerdown',100);send('pointermove',100+${by}/2);send('pointermove',100+${by});send('pointerup',100+${by})`); await sl(300); };
const open = () => A.ev("return Boolean(document.querySelector('dialog[open]'))");

await A.go("/app/goals");
await A.ev("document.querySelector('.tabbar__add').click()");
await A.until("document.querySelector('dialog[open]')?.innerText.includes('هدف تازه')"); await A.shot("phone-plus"); await A.click("هدف تازه"); await A.until("document.querySelector('dialog[open]')?.innerText.includes('نام هدف')"); ok("the plus offers what the page itself adds", true);
await A.ev("document.querySelector('dialog[open] [aria-label=بستن]').click()"); await A.closed(); await A.ev("document.querySelector('.tabbar__add').click()"); await A.click("ثبت تراکنش");
await A.fill("مبلغ", "50000"); await pull(30); ok("a small pull changes nothing", await open());
await A.click("ثبت تراکنش"); await A.closed();
ok("the plus records from any page", sql("select count(*) from finely.transactions t join auth.users u on u.id=t.user_id where u.email='phone@x.io'") === "1");
await A.click("بیشتر"); ok("the sheet has the pages the bar has not", (await A.ev("return document.querySelectorAll('dialog[open] .menu-grid a').length")) === 10, await A.ev("return document.querySelector('dialog[open]').innerText"));
await A.shot("phone-menu"); await pull(200); ok("a pull closes it", !await open());
await A.click("بیشتر"); await A.click("گزارش‌ها"); await A.until("location.pathname==='/app/reports'"); ok("and so does choosing a page", !await open());
await A.go("/app"); await A.ev("[...document.querySelectorAll('.tabbar button')].pop().click()"); await sl(300); ok("no field asked for the focus, so no button wears its ring", await A.ev("return document.activeElement===document.querySelector('dialog[open]')"));
await A.go("/app/transactions"); const seen = () => A.ev("return Boolean(document.querySelector('.filters > .select').offsetParent)");
ok("filters are folded", !await seen()); await A.ev("document.querySelector('.filters__toggle').click()"); await sl(150); ok("and open", await seen()); await wide("open filters");
await A.ev("document.querySelector('.filters > .select button').click()"); await A.until("document.querySelector('.select__list')"); await A.ev("[...document.querySelectorAll('.select__list [role=option]')][1].click()"); await A.ev("document.querySelector('.filters__toggle').click()"); await sl(200);
ok("a folded filter still says it is on", (await A.ev("return document.querySelector('.filters__toggle .count')?.innerText")) === "۱"); await A.click("پاک کردن فیلترها"); await A.shot("phone-list");
// The amount uses the phone's own number keyboard, and the button stays above it.
const amount = () => A.ev("return document.querySelector('.input--hero').value"); const size = (height) => A.s("Emulation.setDeviceMetricsOverride", { width: 390, height, deviceScaleFactor: 2, mobile: true });
const write = (text) => A.ev(`const e=document.querySelector('.input--hero');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(text)});e.dispatchEvent(new Event('input',{bubbles:true}))`);
await A.s("Emulation.setFocusEmulationEnabled", { enabled: true });
const uid = sql("select id from auth.users where email='phone@x.io'"); sql(`update finely.accounts set opening_balance=1000000 where user_id='${uid}'`);
await A.go("/app"); await A.ev("document.querySelector('.tabbar__add').click()"); await A.until("document.querySelector('.input--hero')"); await sl(300);
ok("the phone's number keyboard is asked for at once", (await A.ev("const e=document.querySelector('.input--hero');return e.inputMode+','+(document.activeElement===e)+','+e.readOnly")) === "numeric,true,false"); ok("no keys of our own", !await A.ev("return !!document.querySelector('.keypad')"));
await write("15003"); ok("the amount is grouped", (await amount()) === "۱۵٬۰۰۳", await amount());
// Android: the page gets shorter.
const apart = () => A.ev(`const a=document.querySelector('dialog .form__footer .button--primary').getBoundingClientRect(),h=document.querySelector('.input--hero').getBoundingClientRect(),d=document.querySelector('dialog').getBoundingClientRect();return a.bottom<=innerHeight+1&&h.top>=d.top&&h.bottom<=a.top&&d.top>=0`);
await size(500); await sl(300); ok("amount and button are above the keyboard", await apart()); await A.shot("phone-keyboard"); await size(844); await sl(300);
// An iPhone may push the page up under the keyboard: not at all, a part of it, or all of it.
const pushed = (by) => A.ev(`for(const [k,v] of [['height',innerHeight-340],['offsetTop',${by}]])Object.defineProperty(visualViewport,k,{configurable:true,value:v});visualViewport.dispatchEvent(new Event('scroll'));await new Promise(r=>setTimeout(r,200));const a=document.querySelector('dialog .form__footer .button--primary').getBoundingClientRect(),h=document.querySelector('.input--hero').getBoundingClientRect();return h.top>=${by}&&h.bottom<=a.top&&a.bottom<=innerHeight-340+${by}+1`);
ok("a small room is used well", await A.ev("const t=(h)=>{Object.defineProperty(visualViewport,'height',{configurable:true,value:h});visualViewport.dispatchEvent(new Event('resize'));return document.querySelector('dialog').hasAttribute('data-tight')};return t(320)&&!t(504)"));
for (const by of [0, 150, 340]) ok(`on an iPhone too, pushed ${by}`, await pushed(by)); await A.ev("delete visualViewport.height;delete visualViewport.offsetTop;visualViewport.dispatchEvent(new Event('resize'))"); await sl(200); ok("and it comes back down", await A.ev("return Math.abs(document.querySelector('dialog').getBoundingClientRect().bottom-innerHeight)<2"));
await A.ev("document.querySelectorAll('.picker button')[2].click()"); await sl(100); ok("a category is one tap", (await A.ev("return document.querySelectorAll('.picker [aria-pressed=true]').length+document.querySelectorAll('.picker button')[2].ariaPressed")) === "1true");
await write("15003000"); await A.ev("document.querySelector('dialog .button--primary').click()"); await A.until("document.querySelector('dialog [role=alert]')"); await sl(200);
ok("a warning is not hidden by the button", await A.ev("const m=document.querySelector('dialog [role=alert]').getBoundingClientRect(),a=document.querySelector('dialog .form__footer').getBoundingClientRect();return m.bottom<=a.top+2&&m.top>60"));
await A.ev("document.querySelector('dialog .date-button').focus();document.querySelector('dialog .date-button').click()"); await A.until("document.querySelector('.calendar')"); await sl(350);
ok("the calendar comes from below", await A.ev("const c=document.querySelector('.calendar').getBoundingClientRect();return Math.round(c.width)===innerWidth&&Math.abs(c.bottom-innerHeight)<2"));
await A.ev("document.querySelector('dialog').dispatchEvent(new Event('cancel',{cancelable:true}))"); await sl(200); ok("back closes the calendar first", (await open()) && !await A.ev("return !!document.querySelector('.calendar')"));
await A.ev("document.querySelector('dialog .select button').click()"); await A.until("document.querySelector('.select__list')"); await A.ev("window.__sent=0;document.querySelector('dialog form').addEventListener('submit',()=>window.__sent++,true);const b=document.querySelector('dialog .button--primary');b.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));b.click()"); await sl(200);
ok("a tap beside a list only closes it", await A.ev("return !document.querySelector('.select__list')&&window.__sent===0"));
await A.ev("document.querySelector('dialog').dispatchEvent(new Event('cancel',{cancelable:true}))"); await A.closed(); ok("and then the window", !await open());
await A.go("/app/settings"); ok("settings are folded", !await A.ev("return [...document.querySelectorAll('button')].some(b=>b.innerText.includes('گذاشتن قفل'))")); await A.click("قفل این دستگاه"); await A.until("[...document.querySelectorAll('button')].some(b=>b.innerText.includes('گذاشتن قفل'))"); ok("and open in place", true);
// Names without a space and amounts of a trillion have to fit as well.
const long = "حسابمشترکخیلیطولانیبدونهیچفاصله"; sql(`update finely.accounts set name=name||' ${long}', opening_balance=98765432109870 where user_id='${uid}'; update finely.categories set name=name||' ${long}' where user_id='${uid}';
insert into finely.transactions(user_id,transaction_type,amount,occurred_on,account_id,category_id,note) select '${uid}',c.category_type,87654321098760,current_date,(select id from finely.accounts where user_id='${uid}' limit 1),c.id,'${long}${long}' from finely.categories c where c.user_id='${uid}' limit 6;
insert into finely.budgets(user_id,category_id,monthly_limit,starts_on) select '${uid}',id,12345678901230,date_trunc('month',current_date) from finely.categories where user_id='${uid}' and category_type='expense' limit 2;
insert into finely.goals(user_id,name,target_amount) values('${uid}','${long}',98765432109870);
insert into finely.installments(user_id,name,creditor,monthly_amount,total_installments,total_amount,start_on) values('${uid}','${long}','${long}',8765432109870,12,98765432109870,current_date-40);
insert into finely.cheques(user_id,direction,amount,due_on,party,bank,number) values('${uid}','paid',98765432109870,current_date+2,'${long}','${long}','۱۲۳۴۵۶۷۸۹۰۱۲۳۴۵۶')`);
for (const path of ["", "/accounts", "/categories", "/budgets", "/reports", "/goals", "/recurring", "/installments", "/cheques", "/people", "/spaces", "/investments", "/settings"]) { await A.go(`/app${path}`); await wide(path || "overview"); const cut = await A.ev("const l=[];for(const e of document.querySelectorAll('.content .money, .content button, .content strong')){const b=e.getBoundingClientRect();if(!b.width||e.closest('.table-scroll,.insights,.sr-only,.bone'))continue;const c=e.closest('.card,.hero-card,.tiles')?.getBoundingClientRect();if(b.left<-1||b.right>innerWidth+1||c&&(b.left<c.left-1||b.right>c.right+1))l.push(e.innerText.slice(0,40))}return l"); ok(`${path || "overview"} cuts nothing off`, !cut.length, JSON.stringify(cut)); await A.shot("phone-big" + path.replace("/", "-")); }
A.close(); done();
