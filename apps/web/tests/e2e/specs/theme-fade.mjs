process.on("uncaughtException", (e) => {
  console.log(e.message.slice(0, 400));
  process.exit(1);
});
import { browser, sl, ok, done } from "../lib.mjs";
import fs from "node:fs";
import { execSync } from "node:child_process";
const q = (s) => execSync(`docker exec finely-test-db psql -U postgres -tAc "select ${s} from finely.user_settings s join auth.users u on u.id=s.user_id where email='u@x.io'"`).toString().trim();
const b = await browser("fd", 9491, 1280, false);
await b.login("u@x.io");
await b.until("location.pathname==='/app'");
await b.go("/app/settings");
await b.until("document.querySelector('.segmented')");
await sl(600);
ok("no save button", await b.ev("return ![...document.querySelectorAll('button')].some(e=>e.innerText.trim()==='ذخیره')"));
const btn = (l) => `[...document.querySelectorAll('.segmented button')].find(e=>e.innerText==='${l}')`;
const go = async (l) => {
  await b.ev(btn(l) + ".click()");
  await sl(700);
};
for (const from of ["روشن", "تیره", "مثل سیستم"])
  for (const to of ["سیاه", from]) {
    if (to === from && from === "مثل سیستم") continue;
    if (to === "سیاه") await go(from);
    // per frame: how many different colours each element passes through, and whether anything moves
    const r = await b.ev(
      `const els=[...document.querySelectorAll('body,body *')].filter(e=>e.offsetParent);const seen=els.map(()=>new Set()),h=new Set();let on=true,n=0;const f=()=>{n++;h.add(document.body.scrollHeight+'x'+document.querySelector('.segmented').getBoundingClientRect().top);els.forEach((e,i)=>{const c=getComputedStyle(e);seen[i].add(c.backgroundColor+c.color+c.borderTopColor)});if(on)requestAnimationFrame(f)};f();${btn(to)}.click();await new Promise(r=>setTimeout(r,600));on=false;const bad=els.filter((e,i)=>seen[i].size>2&&!e.closest('.segmented'));return {n,els:els.length,bad:bad.length,who:bad.slice(0,4).map(e=>e.className||e.tagName),moves:h.size,left:document.documentElement.hasAttribute('data-switching')}`,
    );
    ok(`${from} → ${to}: one step, nothing moves`, r.n > 5 && r.bad === 0 && r.moves === 1 && !r.left, JSON.stringify(r));
  }
// what is really painted, at fixed points of the fade
for (const [from, to, f] of [
  ["روشن", "سیاه", "l"],
  ["تیره", "سیاه", "d"],
]) {
  await go(from);
  await b.ev(btn(to) + ".click()");
  await b.until("document.getAnimations().some(a=>a.effect.pseudoElement?.startsWith('::view-transition'))");
  await b.ev("window.__a=document.getAnimations().filter(a=>a.effect.pseudoElement?.startsWith('::view-transition'));__a.forEach(a=>a.pause())");
  for (const t of [0, 50, 100, 150, 200, 249]) {
    await b.ev(`__a.forEach(a=>a.currentTime=${t})`);
    await sl(60);
    fs.writeFileSync(`fade-${f}-${t}.png`, Buffer.from((await b.s("Page.captureScreenshot", { format: "png" })).data, "base64"));
  }
  await b.ev("__a.forEach(a=>a.finish())");
  await sl(300);
}
// quick changes: the last one wins, on screen and in the database
await b.ev(`for(const l of ['روشن','سیاه','تیره','مثل سیستم','روشن','سیاه']){[...document.querySelectorAll('.segmented button')].find(e=>e.innerText===l).click();await new Promise(r=>setTimeout(r,60))}`);
await sl(1500);
ok(
  "last quick choice wins",
  (await b.ev("return document.querySelector('.segmented [aria-pressed=true]').innerText+document.documentElement.hasAttribute('data-switching')")) === "سیاهfalse" && q("theme") === "dark",
  q("theme"),
);
await b.fill("واحد پول", "ریال");
await b.fill("تقویم", "میلادی");
await b.fill("شروع هفته", "دوشنبه");
await sl(700);
ok("selects save at once", q("currency_code||calendar_type||week_start_day") === "IRRgregorian1", q("currency_code||calendar_type||week_start_day"));
await b.go("/app/settings");
ok("kept after reload", (await b.ev("return [...document.querySelectorAll('.form__thirds [role=combobox]')].map(e=>e.innerText.trim()).join()")) === "ریال,میلادی,دوشنبه");
await b.fill("واحد پول", "تومان");
await b.fill("تقویم", "شمسی");
await b.fill("شروع هفته", "شنبه");
await sl(500);
await b.ev("const f=window.fetch;window.fetch=(u,o)=>String(u?.url??u).includes('user_settings')?Promise.reject(new TypeError('Failed to fetch')):f(u,o)");
await b.fill("واحد پول", "ریال");
await b.until("document.querySelector('.card .message.is-error')");
ok("a failed save says so and goes back", (await b.ev("return document.querySelector('.form__thirds [role=combobox]').innerText.trim()")) === "تومان");
b.close();
done();
