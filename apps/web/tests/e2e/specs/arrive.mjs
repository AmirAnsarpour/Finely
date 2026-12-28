// What comes in from outside: bank messages from the user's phone, and the file of another app.
import { zip } from "../../zip.ts";
import { base, browser, done, ok, sl, sql } from "../lib.mjs";
const A = await browser("arrive", 9593);
const email = "arrive@x.io";
await A.signup(email);
const uid = sql(`select id from auth.users where email='${email}'`);
sql(`update finely.accounts set opening_balance=500000000 where user_id='${uid}' and name='کارت بانکی'`);

await A.go("/app/settings");
await A.click("وصل کردن آیفون");
await A.until("document.querySelectorAll('.copy code').length===2");
const [address, key] = await A.ev("return [...document.querySelectorAll('.copy code')].map(e=>e.innerText)");
ok("the page shows an address and a key once", address === `${base}/api/sms` && /^[0-9a-f]{64}$/.test(key), address);
await A.click("امتحان کلید");
await A.until("document.body.innerText.includes('کلید درست است')");
await A.shot("sms-link");
const send = async (text, with_key = key) => {
  const response = await fetch(address, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: with_key, text }) });
  return { status: response.status, ...(await response.json()) };
};
const count = () => sql(`select count(*) from finely.inbox where user_id='${uid}'`);
const message = "بانک ملت\nبرداشت 1,250,000\nکارت 6037*4321\nمانده 498,750,000\n14:22";
let answer = await send(message);
ok("a bank message is taken", answer.status === 200 && answer.ok && count() === "1", JSON.stringify(answer));
await send(message);
ok("the same one twice is one", count() === "1");
for (const text of ["رمز پویا: 482913\nخرید 1,200,000 ریال\nکارت 1234", "سلام، شب میای؟ شام 7:30"]) await send(text);
ok("a password or a private message leaves nothing behind", count() === "1");
ok("the text itself is nowhere", sql(`select (select count(*) from finely.inbox i where i::text like '%ملت%' or i::text like '%6037%')`) === "0");
answer = await send(message, "0".repeat(64));
ok("a wrong key is refused", answer.status === 401);
ok("nonsense is refused", (await fetch(address, { method: "POST", body: "x" })).status === 401);

await A.go("/app");
await A.until("document.querySelector('.row--pending')?.innerText.includes('برداشت')");
await A.shot("inbox");
ok("nothing counts before the yes", sql(`select count(*) from finely.transactions where user_id='${uid}'`) === "0");
await A.ev("document.querySelector('[aria-label=\"ثبت برداشت\"]').click()");
await A.until("document.querySelector('dialog[open] .input--hero')?.value==='۱۲۵٬۰۰۰'");
await A.shot("inbox-confirm");
await A.fill("دسته", "حمل‌ونقل");
await A.click("ثبت تراکنش");
await A.closed();
ok("confirmed with a category", sql(`select t.amount||'/'||c.name from finely.transactions t join finely.categories c on c.id=t.category_id where t.user_id='${uid}'`) === "1250000/حمل‌ونقل");
await A.until("![...document.querySelectorAll('.card h2')].some(h=>h.innerText.includes('پیامک'))");
await send(message);
await A.go("/app");
await sl(500);
ok("and does not come back", !(await A.text()).includes("از پیامک‌ها رسیده"));
await send("واریز به حساب 4321\nمبلغ 9,000,000 ریال");
await A.go("/app");
await A.until("document.querySelector('.row--pending')?.innerText.includes('کارت بانکی')");
ok("the next one already knows its account", true);
await A.ev("document.querySelector('[aria-label=\"رد کردن واریز\"]').click()");
await A.until("!document.querySelector('.row--pending')");
ok("or it is refused", sql(`select count(*) from finely.transactions where user_id='${uid}'`) === "1");
await A.go("/app/settings");
await A.click("خاموش کن");
await A.click("مطمئنی؟ خاموش کن");
await A.until("[...document.querySelectorAll('button')].some(b=>b.innerText.includes('وصل کردن آیفون'))");
ok("switched off, the key is dead", (await send(message)).status === 401);

const cell = (value) => `<c t="inlineStr"><is><t>${value}</t></is></c>`;
const sheet = (rows) => zip({ "xl/workbook.xml": "<workbook/>", "xl/worksheets/sheet1.xml": `<worksheet><sheetData>${rows.map((row) => `<row>${row.map((value) => (typeof value === "number" ? `<c><v>${value}</v></c>` : cell(value))).join("")}</row>`).join("")}</sheetData></worksheet>` }).toString("base64");
const head = ["تاریخ", "نوع", "مبلغ", "دسته‌بندی", "زیر دسته", "حساب", "توضیحات"];
const rows = [
  ["1405/09/01", "هزینه", 120000, "خوراک", "کافه", "بانک ملت", "قهوه"],
  ["1405/09/01", "هزینه", 120000, "خوراک", "کافه", "بانک ملت", "قهوه"],
  ["1405/09/02", "هزینه", 80000, "حمل‌ونقل", "", "نقدی", "تاکسی"],
  ["1405/09/03", "درآمد", 30000000, "حقوق", "", "بانک ملت", ""],
  ["جمع کل", "", 30320000, "", "", "", ""],
];
const drop = async (base64) => {
  await A.ev(`const f=new File([Uint8Array.from(atob('${base64}'),c=>c.charCodeAt(0))],'poolaki.xlsx');const t=new DataTransfer();t.items.add(f);const i=document.querySelector('input[type=file][accept*=xlsx]');i.files=t.files;i.dispatchEvent(new Event('change',{bubbles:true}))`);
  await A.until("document.querySelector('dialog[open]')?.innerText.includes('این‌طور ثبت می‌شود')");
};
await drop(sheet([["گزارش"], head, ...rows]));
await A.shot("import");
const text = await A.ev("return document.querySelector('dialog[open]').innerText");
ok("it finds the columns and shows what it read", text.includes("۳ هزینه") && text.includes("۱ درآمد") && text.includes("۱ ردیف کنار می‌ماند"), text);
await A.click("۴ تراکنش را بیاور");
await A.closed();
await A.until("document.body.innerText.includes('۴ تراکنش وارد شد')");
const all = () => sql(`select string_agg(t.amount||' '||c.name||coalesce(' < '||p.name,'')||' '||a.name,' | ' order by t.occurred_on,t.amount) from finely.transactions t join finely.categories c on c.id=t.category_id left join finely.categories p on p.id=c.parent_id join finely.accounts a on a.id=t.account_id where t.user_id='${uid}' and t.note is distinct from '' and t.occurred_on<current_date-5 or t.user_id='${uid}' and t.amount=300000000`);
ok("accounts, categories and subcategories come along", all() === "1200000 کافه < خوراک بانک ملت | 1200000 کافه < خوراک بانک ملت | 800000 حمل‌ونقل نقدی | 300000000 حقوق بانک ملت", all());
ok("names that exist are used again", sql(`select count(*) from finely.accounts where user_id='${uid}'`) === "3" && sql(`select count(*) from finely.categories where user_id='${uid}' and name in ('حقوق','حمل‌ونقل')`) === "2");
await drop(sheet([head, ...rows.slice(0, 4), ["1405/09/04", "هزینه", 5000, "خوراک", "", "نقدی", "نان"]]));
await A.click("۵ تراکنش را بیاور");
await A.closed();
await A.until("document.body.innerText.includes('۱ تراکنش وارد شد')");
ok("a newer file adds only what is new", (await A.text()).includes("۴ مورد از قبل بود") && sql(`select count(*) from finely.transactions where user_id='${uid}'`) === "6");
await A.ev("[...document.querySelectorAll('.toast button')].find(b=>b.innerText.includes('برگردان')).click()");
await sl(800);
ok("and undo takes back only that", sql(`select count(*) from finely.transactions where user_id='${uid}'`) === "5");
A.close();

const P = await browser("phone", 9595, 390, true);
await P.login(email);
await P.go("/app/settings");
await P.click("پیامک بانک از آیفون"); // folded on a phone
await P.until("[...document.querySelectorAll('button')].some(b=>b.innerText.includes('وصل کردن آیفون'))");
await P.click("وصل کردن آیفون");
await P.until("document.querySelectorAll('.copy code').length===2");
await P.shot("sms-link-phone");
await P.go("/app/cheques");
await P.go("/app/transactions");
await P.click("ثبت تراکنش");
await P.click("تقسیم بین چند دسته");
await P.shot("split-phone");
P.close();
done();
