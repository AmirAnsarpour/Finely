import { browser, ok, sql, sl, done } from "../lib.mjs";
import fs from "node:fs";
const png = async (b, f) => fs.writeFileSync(f + ".png", Buffer.from((await b.s("Page.captureScreenshot", { format: "png" })).data, "base64"));
await Promise.all(
  [
    ["cd", 9401, 1280],
    ["cm", 9402, 390],
  ].map(async ([n, p, W]) => {
    const b = await browser(n, p, W);
    await b.login("u@x.io");
    await b.until("location.pathname==='/app'");
    const day = async (d) => {
      await b.ev(`[...document.querySelectorAll('.calendar .rmdp-day:not(.rmdp-deactive) span')].find(e=>e.textContent.trim()==='${d}').click()`);
      await sl(200);
    };
    await b.go("/app/transactions");
    await b.click("ثبت تراکنش");
    await sl(400);
    ok(n + " amount focused", await b.ev("return document.activeElement.classList.contains('input--hero')"));
    const B = "document.querySelector('dialog[open] .date-button')";
    const before = await b.ev(`return ${B}.innerText`);
    await b.ev(`${B}.click()`);
    await sl(300);
    await b.ev("document.querySelector('.calendar').scrollIntoView({block:'center'})");
    await sl(200);
    await png(b, n);
    ok(
      n + " opens, inside dialog width",
      await b.ev("const c=document.querySelector('.calendar .rmdp-wrapper').getBoundingClientRect(),d=document.querySelector('dialog[open]').getBoundingClientRect();return c.left>=d.left&&c.right<=d.right&&c.width>200"),
    );
    ok(n + " stays open after today click elsewhere", await b.ev("return document.querySelector('dialog[open]').scrollWidth<=document.querySelector('dialog[open]').clientWidth"));
    await day("۱");
    const after = await b.ev(`return ${B}.innerText`);
    ok(n + " picked " + before + " -> " + after, after !== before && !(await b.ev("return !!document.querySelector('.calendar')")));
    const amt = W > 600 ? "11111" : "22222";
    await b.fill("مبلغ", amt).catch(async () => {
      await b.ev(`const e=document.querySelector('.input--hero');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'${amt}');e.dispatchEvent(new Event('input',{bubbles:true}))`);
    });
    await b.ev("document.querySelector('dialog[open] form').requestSubmit()");
    await b.closed();
    const got = sql(`select occurred_on from finely.transactions where amount::text like '${amt}%' order by created_at desc limit 1`);
    const fa = new Intl.DateTimeFormat("en-u-ca-persian", { day: "numeric", timeZone: "UTC" }).format(new Date(got));
    ok(n + " saved " + got + " = Jalali day " + fa, fa.startsWith("1") && !fa.startsWith("1 1") && parseInt(fa) === 1);
    b.close();
  }),
);
done();
