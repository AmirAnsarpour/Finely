// Small things that are felt all day: the caret in an amount, hidden amounts that do not move anything, the free place in the bar, money kept aside, soft page changes.
import { browser, done, ok, sl, sql } from "../lib.mjs";
const A = await browser("everyday", 9621, 390);
await A.signup("everyday@x.io", "نیما");
const uid = sql("select id from auth.users where email='everyday@x.io'");
sql(`update finely.accounts set opening_balance=100000000 where user_id='${uid}' and name='کارت بانکی';
 insert into finely.categories(user_id,name,category_type,parent_id) select '${uid}',n,'expense',(select id from finely.categories where user_id='${uid}' and name='خوراک و رستوران') from unnest(array['کافه','سوپرمارکت']) n;
 insert into finely.transactions(user_id,transaction_type,amount,occurred_on,account_id,category_id,note) select '${uid}','expense',1230000,current_date,(select id from finely.accounts where user_id='${uid}' and name='کارت بانکی'),(select id from finely.categories where user_id='${uid}' and name='کافه'),'قهوه'`);
await A.s("Emulation.setFocusEmulationEnabled", { enabled: true });
const close = async () => { await A.ev("document.querySelector('dialog[open] [aria-label=بستن]').click()"); await A.closed(); };

// The caret stays where the person put it.
await A.go("/app");
await A.ev("document.querySelector('.tabbar__add').click()");
await A.until("document.querySelector('.input--hero')");
await sl(500);
const field = () => A.ev("const e=document.querySelector('.input--hero');return e.value+'|'+e.selectionStart");
// The browser's own editing command: made-up key presses get lost while other windows are busy.
const press = async (command) => { await A.ev(`document.execCommand('${command}')`); await sl(60); };
const at = (place) => A.ev(`const e=document.querySelector('.input--hero');e.focus();e.setSelectionRange(${place},${place})`);
await A.ev("document.querySelector('.input--hero').focus()");
for (const digit of "1234567") { await A.s("Input.insertText", { text: digit }); await sl(30); }
ok("typed from the end", (await field()) === "۱٬۲۳۴٬۵۶۷|9", await field());
await at(4);
await press("delete");
ok("a digit in the middle goes, the caret stays", (await field()) === "۱۲۴٬۵۶۷|2", await field());
await A.s("Input.insertText", { text: "9" });
await sl(60);
ok("another one comes in its place", (await field()) === "۱٬۲۹۴٬۵۶۷|4", await field());
await A.s("Input.insertText", { text: "۸" });
await sl(60);
ok("Persian digits too", (await field()) === "۱۲٬۹۸۴٬۵۶۷|5", await field());
await at(3);
await press("delete");
ok("over a separator the digit behind it goes", (await field()) === "۱٬۹۸۴٬۵۶۷|2", await field());
await at(1);
await press("forwardDelete");
ok("and forward the one after it", (await field()) === "۱۸۴٬۵۶۷|1", await field());

// Left empty, the browser answers in our language, and once it is filled nothing stands in the way.
await A.ev("const e=document.querySelector('.input--hero');e.focus();e.select()");
await press("delete");
await A.ev("document.querySelector('dialog .button--primary').click()");
ok("an empty amount is answered in Persian", (await A.ev("return document.querySelector('.input--hero').validationMessage")) === "این را خالی نگذار.", await A.ev("return document.querySelector('.input--hero').validationMessage"));
await A.s("Input.insertText", { text: "184567" });
await sl(60);
ok("and filled it is fine", await A.ev("return document.querySelector('dialog form').checkValidity()"));
ok("pressing the kind does not close the keyboard", await A.ev("const b=document.querySelector('dialog .segmented button');return !b.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,cancelable:true}))"));

// Subcategories are one tap away, and switching the kind does not jump.
await A.ev("[...document.querySelectorAll('.picker button')].find(b=>b.innerText.includes('خوراک')).click()");
await A.until("[...document.querySelectorAll('.subs button')].some(b=>b.innerText.trim()==='سوپرمارکت')");
await A.ev("[...document.querySelectorAll('.subs button')].find(b=>b.innerText.trim()==='سوپرمارکت').click()");
await sl(400);
const heights = await A.ev(`const d=document.querySelector('dialog[open]');const l=[d.getBoundingClientRect().height];[...d.querySelectorAll('.segmented button')].find(b=>b.innerText.trim()==='انتقال').click();const end=performance.now()+700;while(performance.now()<end){await new Promise(requestAnimationFrame);l.push(d.getBoundingClientRect().height)}return l.map(Math.round)`);
const steps = new Set(heights).size;
ok("the window glides to its new height", heights[0] === heights.at(-1) || steps > 4, heights.join());
await A.ev("[...document.querySelectorAll('dialog .segmented button')].find(b=>b.innerText.trim()==='هزینه').click()");
await sl(500);
await A.ev("[...document.querySelectorAll('.picker button')].find(b=>b.innerText.includes('خوراک')).click()");
await A.until("document.querySelector('.subs')");
await A.ev("[...document.querySelectorAll('.subs button')].find(b=>b.innerText.trim()==='سوپرمارکت').click()");
await A.shot("everyday-form");
await A.ev("document.querySelector('dialog form').requestSubmit()");
await A.closed();
ok("saved under the subcategory", sql(`select c.name||t.amount from finely.transactions t join finely.categories c on c.id=t.category_id where t.user_id='${uid}' and t.note=''`) === "سوپرمارکت1845670");
await A.go("/app/transactions");
ok("a row says both names", (await A.text()).includes("خوراک و رستوران › کافه") && (await A.text()).includes("سوپرمارکت | خوراک و رستوران"), await A.text());
await A.go("/app/reports");
await A.until("document.querySelector('.content').innerText.includes('سوپرمارکت')");
ok("the report counts the parts", (await A.text()).includes("کافه"));
await A.ev("[...document.querySelectorAll('.content a')].find(a=>a.innerText.includes('کافه')).click()");
await A.until("location.pathname==='/app/transactions'&&document.querySelector('.list-summary')?.innerText.includes('۱ تراکنش')");
ok("and a tap shows its transactions", (await A.text()).includes("قهوه"));

// Money kept aside.
await A.go("/app");
await A.click("کنار بگذار");
await A.fill("چقدر خرج نشود", "6000000");
await A.ev("document.querySelector('dialog form').requestSubmit()");
await A.closed();
await A.until("document.querySelector('.hero__parts')?.innerText.includes('کنار گذاشته')");
ok("kept until the end of a month", sql(`select reserve||'/'||(reserve_until>current_date) from finely.user_settings where user_id='${uid}'`) === "60000000/true");
await sl(1200);
await A.shot("everyday-aside");
ok("the first number leaves out what is kept aside", (await A.ev("return document.querySelector('.hero-card strong .sr-only').textContent.replace(/[^۰-۹]/g,'')")) === "۳۶۹۲۴۳۳", await A.ev("return document.querySelector('.hero-card strong .sr-only').textContent"));
await A.ev("document.querySelector('.tabbar__add').click()");
await A.fill("مبلغ", "9000000");
await A.ev("document.querySelector('dialog form').requestSubmit()");
await A.until("document.querySelector('dialog .message.is-warning')");
ok("an expense that needs it says so first", (await A.ev("return document.querySelector('dialog .message.is-warning').innerText")).includes("کنار"), await A.ev("return document.querySelector('dialog .message.is-warning').innerText"));
await A.shot("everyday-kept");
await close();
sql(`update finely.user_settings set reserve_until=current_date where user_id='${uid}'`);
await A.go("/app");
ok("on its day it is free again", !(await A.ev("return document.querySelector('.hero-card').innerText")).includes("کنار گذاشته"));
ok("and back in the first number", (await A.ev("return document.querySelector('.hero-card strong .sr-only').textContent.replace(/[^۰-۹]/g,'')")) === "۹۶۹۲۴۳۳");

// Hiding the amounts moves nothing.
for (const page of ["", "/transactions", "/accounts", "/reports", "/categories"]) {
  await A.go(`/app${page}`);
  await sl(1200);
  const measure = () => A.ev("return {wide:document.documentElement.scrollWidth,high:document.documentElement.scrollHeight,boxes:[...document.querySelectorAll('.content .money, .content strong, .content .row, .content .card')].filter(e=>e.offsetParent).map(e=>{const b=e.getBoundingClientRect();return [b.x,b.y,b.width,b.height]})}");
  const shown = await measure();
  await A.ev("[...document.querySelectorAll('.eye-toggle')].find(e=>e.offsetParent).click()");
  await sl(400);
  const hidden = await measure();
  const moved = shown.boxes.length === hidden.boxes.length ? Math.max(0, ...shown.boxes.flatMap((box, i) => box.map((value, j) => Math.abs(value - hidden.boxes[i][j])))) : Infinity;
  ok(`the eye moves nothing on ${page || "the overview"}`, moved < 1 && shown.wide === hidden.wide && hidden.wide <= 390 && shown.high === hidden.high && shown.boxes.length > 3, JSON.stringify([moved, shown.wide, hidden.wide, shown.high, hidden.high, shown.boxes.length, hidden.boxes.length]));
  await A.ev("[...document.querySelectorAll('.eye-toggle')].find(e=>e.offsetParent).click()");
}

// The place beside the plus.
const bar = () => A.ev("return [...document.querySelectorAll('.tabbar > *')].map(e=>e.innerText.trim()).join('|')");
ok("budgets are there at first", (await bar()).includes("بودجه"), await bar());
await A.click("بیشتر");
await A.click("عوض کردن");
await A.click("چک‌ها");
await A.until("[...document.querySelectorAll('.tabbar a')].some(a=>a.innerText.includes('چک‌ها'))");
await sl(300);
ok("any page of the list can take it", !(await bar()).includes("بودجه") && sql(`select quick_tab from finely.user_settings where user_id='${uid}'`) === "cheques", await bar());
await A.ev("localStorage.removeItem('finely.tab')");
await A.go("/app");
await A.until("[...document.querySelectorAll('.tabbar a')].some(a=>a.innerText.includes('چک‌ها'))");
ok("it follows to another device", true);

// From page to page.
await A.ev("window.__seen=[];new MutationObserver(()=>window.__seen.push(document.documentElement.hasAttribute('data-moving'))).observe(document.documentElement,{attributes:true,attributeFilter:['data-moving']});document.querySelector('.tabbar a[href=\"/app/transactions\"]').click()");
await A.until("location.pathname==='/app/transactions'&&!document.documentElement.hasAttribute('data-moving')&&window.__seen.length>1");
ok("pages cross over softly, and it ends", (await A.ev("return window.__seen")).join() === "true,false", (await A.ev("return window.__seen")).join());
await A.s("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
await A.ev("window.__seen=[];document.querySelector('.tabbar a[href=\"/app\"]').click()");
await A.until("location.pathname==='/app'");
await sl(300);
ok("not for someone who asked for less motion", !(await A.ev("return window.__seen")).length);
A.close();
done();
