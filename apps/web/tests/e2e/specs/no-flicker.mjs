process.on("uncaughtException", (e) => {
  console.log(e.message.slice(0, 300));
  process.exit(1);
});
import { browser, sl, ok, done } from "../lib.mjs";
import fs from "node:fs";
const b = await browser("fl", 9461, 1280, true);
await b.login("u@x.io");
await b.until("location.pathname==='/app'");
const rec = `const log=[];let on=true;const f=()=>{const d=document.querySelector('dialog[open]'),g=document.querySelectorAll('.dialog-ghost');log.push([d?+(+getComputedStyle(d).opacity).toFixed(2):null,d?Math.round(d.getBoundingClientRect().height/(new DOMMatrix(getComputedStyle(d).transform).a)):0,g.length,g[0]?+(+getComputedStyle(g[0]).opacity).toFixed(2):null,document.documentElement.scrollWidth,Math.round(scrollY)]);if(on)requestAnimationFrame(f)};`;
for (const [p, l] of [
  ["/app", "ثبت تراکنش"],
  ["/app/transactions", "ثبت تراکنش"],
  ["/app/goals", "واریز"],
  ["/app/goals", "ویرایش"],
  ["/app/installments", "همهٔ قسط‌ها"],
  ["/app/installments", "یادآور"],
  ["/app/accounts", "حساب تازه"],
  ["/app/budgets", "بودجهٔ تازه"],
  ["/app/recurring", "مورد تازه"],
  ["/app/settings", "تغییر رمز"],
]) {
  await b.go(p);
  await sl(900);
  const q = `[...document.querySelectorAll('.content button')].find(e=>!e.disabled&&e.innerText.trim()${p === "/app/settings" ? "===" : ".startsWith("}'${l}'${p === "/app/settings" ? "" : ")"})`;
  if (!(await b.ev(`return !!${q}`))) {
    console.log("SKIP", p, l);
    continue;
  }
  for (const turn of [1, 2]) {
    const o = await b.ev(rec + `${q}.click();requestAnimationFrame(f);await new Promise(r=>setTimeout(r,800));on=false;return log`);
    const s = o.filter((x) => x[0] !== null);
    ok(
      `${p} ${l} opens once #${turn}`,
      s.length > 10 &&
        s[0][0] < 0.4 &&
        s.every((x, i) => !i || x[0] >= s[i - 1][0]) &&
        s.at(-1)[0] === 1 &&
        o.slice(o.findIndex((x) => x[0] !== null)).every((x) => x[0] !== null) &&
        o.every((x) => x[2] === 0) &&
        new Set(s.map((x) => x[1])).size <= 2 &&
        new Set(o.map((x) => x[4])).size === 1,
      JSON.stringify(s.slice(0, 14)),
    );
    const c = await b.ev(rec + `document.querySelector('dialog [aria-label=بستن]').click();requestAnimationFrame(f);await new Promise(r=>setTimeout(r,450));on=false;return log`);
    const v = c.map((x) => x[0] ?? x[3] ?? 0);
    ok(`${p} ${l} closes once #${turn}`, v[0] > 0.7 && v.every((x, i) => !i || x <= v[i - 1] + 0.01) && v.at(-1) === 0, JSON.stringify(v.slice(0, 20)));
  }
}
await b.go("/app/transactions");
await b.click("ثبت تراکنش");
await sl(500);
await b.ev("document.querySelector('dialog .date-button').click()");
await sl(400);
ok("calendar small", await b.ev("const r=document.querySelector('.calendar').getBoundingClientRect();window.__c=[r.width,r.height].join('x');return r.width<=274&&r.height<310"), await b.ev("return window.__c"));
fs.writeFileSync("fl-cal.png", Buffer.from((await b.s("Page.captureScreenshot", { format: "png" })).data, "base64"));
b.close();
done();
