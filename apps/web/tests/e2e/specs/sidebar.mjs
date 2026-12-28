import { browser, sl, ok, done } from "../lib.mjs";
import fs from "node:fs";
for (const [n, port, w, th] of [
  ["a", 9471, 1280, "dark"],
  ["b", 9472, 1280, "light"],
  ["c", 9473, 390, "dark"],
]) {
  const b = await browser(n, port, w, th === "dark");
  await b.login("u@x.io");
  await b.until("location.pathname==='/app'");
  await b.ev(`document.documentElement.dataset.theme='${th}'`);
  if (w < 600) {
    await b.ev("[...document.querySelectorAll('.tabbar button')].at(-1).click()");
    await sl(400);
  }
  await b.ev(`document.querySelector('${w < 600 ? "dialog[open]" : ".sidebar"} .sidebar__user strong').textContent='امیرحسین انصارپور کاشانی نمونه'`);
  const snap = async (s) => {
    const r = await b.ev(`const r=document.querySelector('${w < 600 ? "dialog[open]" : ".sidebar"}').getBoundingClientRect();return [r.x,r.width]`);
    fs.writeFileSync(`side-${n}${s}.png`, Buffer.from((await b.s("Page.captureScreenshot", { format: "png", clip: { x: Math.max(0, r[0]), y: 600, width: r[1], height: 300, scale: 1.4 } })).data, "base64"));
  };
  await snap("");
  ok(n + " name stays inside", await b.ev(`const u=document.querySelector('${w < 600 ? "dialog[open]" : ".sidebar"} .sidebar__user');return u.scrollWidth<=u.clientWidth`));
  await b.ev(`document.querySelector('${w < 600 ? "dialog[open]" : ".sidebar"} .sidebar__user a').click()`);
  await b.until("location.pathname==='/app/settings'");
  await sl(700);
  if (w > 600) await snap("2");
  if (n === "c") {
    ok("the menu closes behind it", await b.ev("return !document.querySelector('dialog[open]')"));
    await b.ev("[...document.querySelectorAll('.tabbar button')].at(-1).click()");
    await b.until("document.querySelector('dialog[open]')");
    await b.ev("document.querySelector('dialog[open] [aria-label=\"خروج از حساب\"]').click()");
    await b.until("location.pathname==='/'");
    ok("sign out works", true);
  }
  b.close();
}
done();
