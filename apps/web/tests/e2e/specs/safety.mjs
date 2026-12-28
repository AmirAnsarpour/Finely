// Robots, too many tries, errors and their alerts, the health page, old prices, and deleting an account.
import { base, browser, done, ok, sl, sql } from "../lib.mjs";
const stand = async (path) => (await fetch("http://localhost:3988" + path)).json();
const post = async (path, fields, headers = {}) => (await fetch(base + path, { method: "POST", redirect: "manual", headers, body: new URLSearchParams(fields) })).headers.get("location") ?? "";
ok("a robot that fills the hidden field makes no account", (await post("/auth/signup", { email: "bot@x.io", password: "password1", website: "http://spam" })).includes("confirm-email") && sql("select count(*) from auth.users where email='bot@x.io'") === "0");
const tries = [];
for (let i = 0; i < 12; i++) tries.push(await post("/auth/login", { email: "guess@x.io", password: `wrong${i}` }, { "x-forwarded-for": `10.1.1.${i}` }));
ok("guessing one password stops after ten tries", tries[9].includes("credentials") && tries[10].includes("rate"), tries.slice(8));
ok("another person is not held up by it", (await post("/auth/login", { email: "calm@x.io", password: "wrong" }, { "x-forwarded-for": "10.1.1.1" })).includes("credentials"));
ok("counters hold no address and no email", !/guess|10\.1/.test(sql("select string_agg(key,',') from finely.rate_limits")));
const health = await fetch(base + "/api/health");
ok("uptime check", health.status === 200 && (await health.json()).ok === true);

let price = await (await fetch(base + "/api/prices")).json();
ok("prices", price.old === false && price.prices.usdt === 1000000, price);
await stand("/__prices?on=0");
const cut = Date.now();

const pulse = (body, origin = base) => fetch(base + "/api/pulse", { method: "POST", headers: { origin, "Content-Type": "application/json" }, body: JSON.stringify(body) });
await pulse({ kind: "error", code: "X1", message: "from elsewhere", path: "/app" }, "https://evil.example");
await pulse({ kind: "error", code: "TEST9", message: 'broke at "ناهار با علی" 45000', path: "/app/goals?secret=1" });
await pulse({ kind: "error", code: "TEST9", message: 'broke at "شام" 99', path: "/app/goals" });
await sl(1500);
ok("an error is kept without what the user wrote, and counted", sql("select code||'/'||message||'/'||path||'/'||count from finely.error_log where code in ('X1','TEST9')") === "TEST9/broke at … #//app/goals/2", sql("select code,message,path,count from finely.error_log"));
ok("one alert for it", (await stand("/__alerts")).filter((text) => text.includes("TEST9")).length === 1, await stand("/__alerts"));

const admin = "00000000-0000-4000-8000-00000000ad31";
sql(`insert into auth.users(id,email,password) values('${admin}','admin@x.io','password1'); insert into finely.profiles(id,display_name) values('${admin}','مدیر')`);
const A = await browser("safety", 9571);
await A.login("admin@x.io");
await A.go("/app/health");
await A.until("document.querySelector('.facts')");
let text = await A.text();
ok("the admin sees the state of the site", text.includes("اتصال‌ها") && text.includes("TEST9") && text.includes("برگشته‌ها"), text);
await A.shot("health");
await A.ev("document.querySelector('[aria-label=\"خروج از حساب\"]').click()");
await A.until("location.pathname==='/'");

await A.signup("bye@x.io", "رفتنی");
await A.go("/app/health");
await A.until("document.body.innerText.includes('برای مدیر سایت')");
ok("nobody else sees it", !(await A.text()).includes("TEST9"));
await A.go("/app/settings");
const uid = sql("select id from auth.users where email='bye@x.io'");
await A.click("حذف حساب");
await A.fill("رمز عبور", "wrongpass");
await A.click("برای همیشه پاک کن");
await A.until("document.querySelector('dialog[open] .is-error')");
ok("a wrong password deletes nothing", (await A.ev("return document.querySelector('dialog[open] .is-error').innerText")).includes("رمز درست نیست") && sql(`select count(*) from finely.accounts where user_id='${uid}'`) === "2");
await A.shot("delete");
await A.fill("رمز عبور", "password1");
await A.click("برای همیشه پاک کن");
await A.until("location.pathname==='/login'");
ok("everything is gone, here and there", (await A.text()).includes("داده‌هایت پاک شد") && sql(`select (select count(*) from auth.users where id='${uid}')+(select count(*) from finely.accounts where user_id='${uid}')`) === "0" && (await A.ev("return Object.keys(localStorage).filter(k=>k.startsWith('finely.')&&!['finely.theme','finely.black'].includes(k)).length")) === 0, await A.ev("return Object.keys(localStorage)"));

// The price source has been away for more than a minute by now.
await sl(Math.max(0, 62_000 - (Date.now() - cut)));
for (let i = 0; i < 10 && !price.old; i++) {
  price = await (await fetch(base + "/api/prices")).json();
  await sl(700);
}
ok("the last prices stay, marked as old", price.old === true && price.prices.usdt === 1000000 && price.at < Date.now() - 50_000, price);
await A.signup("coin@x.io");
await A.go("/app/investments");
await A.until("document.body.innerText.includes('منبع قیمت الان جواب نمی‌دهد')");
ok("and the page says from when", true);
await stand("/__prices?on=1");
A.close();
done();
