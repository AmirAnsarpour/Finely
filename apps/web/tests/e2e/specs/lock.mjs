// The lock on this device: a PIN, a fingerprint, waiting after wrong tries, and no way around it.
import { browser, done, ok, sl } from "../lib.mjs";
const A = await browser("lock", 9603, 390);
await A.signup("lock@x.io");
await A.s("WebAuthn.enable");
const { authenticatorId } = await A.s("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
const locked = () => A.ev("return document.documentElement.hasAttribute('data-locked')&&!!document.querySelector('dialog.lock[open]')&&getComputedStyle(document.querySelector('.shell')).visibility==='hidden'");
const type = async (pin) => {
  for (const digit of pin) await A.ev(`[...document.querySelectorAll('.lock__keys button')].find(b=>b.innerText.trim()==='${"۰۱۲۳۴۵۶۷۸۹"[digit]}').click()`);
  await sl(900);
};
const settings = async () => {
  await A.go("/app/settings");
  await A.click("قفل این دستگاه"); // folded on a phone
};
await settings();
await A.click("گذاشتن قفل");
await A.fill("رمز (۴", "1234");
await A.fill("تکرار رمز", "1234");
await A.click("ذخیره");
await A.until("document.querySelector('dialog[open] [role=alert]')?.innerText.includes('حدس')");
ok("an easy PIN is refused", true);
await A.fill("رمز (۴", "2580");
await A.fill("تکرار رمز", "۲۵۸۰");
await A.click("ذخیره");
await A.closed();
await A.until("[...document.querySelectorAll('button')].some(b=>b.innerText.includes('الان قفل کن'))");
ok("the PIN itself is not stored", !(await A.ev("return JSON.stringify({...localStorage})")).includes("2580"));
await A.click("الان قفل کن");
await A.until("document.querySelector('dialog.lock[open]')");
await A.shot("lock");
ok("locked, and the page behind is not visible", await locked());
await type("1111");
ok("a wrong PIN does not open", (await locked()) && (await A.ev("return document.querySelector('.lock').innerText")).includes("درست نیست"));
await A.s("Page.reload");
await sl(1200);
await A.until("document.querySelector('dialog.lock[open]')");
ok("a reload does not open", await locked());
for (const key of ["Escape", "Escape", "Escape"]) for (const kind of ["keyDown", "keyUp"]) await A.s("Input.dispatchKeyEvent", { type: kind, key, code: key, windowsVirtualKeyCode: 27 });
await sl(200);
ok("Escape does not open", await locked());
await type("2580");
ok("the right PIN opens", !(await locked()) && (await A.ev("return getComputedStyle(document.querySelector('.shell')).visibility")) === "visible");
await settings();
ok("a reload soon after stays open", !(await locked()));

await A.until("[...document.querySelectorAll('label')].some(e=>e.innerText.includes('اثر انگشت'))", "the fingerprint is offered");
await A.ev("[...document.querySelectorAll('label')].find(e=>e.innerText.includes('اثر انگشت')).querySelector('input').click()");
await A.until("JSON.parse(localStorage.getItem('finely.lock')).passkey");
await A.s("WebAuthn.setUserVerified", { authenticatorId, isUserVerified: false });
await A.click("الان قفل کن");
await sl(700);
ok("a stranger's finger does not open", await locked());
await A.s("WebAuthn.setUserVerified", { authenticatorId, isUserVerified: true });
await A.ev("document.querySelector('.lock__keys [aria-label*=انگشت]').click()");
await A.until("!document.documentElement.hasAttribute('data-locked')");
ok("the right finger does", true);

await A.ev("const l=JSON.parse(localStorage.getItem('finely.lock'));delete l.passkey;localStorage.setItem('finely.lock',JSON.stringify(l));sessionStorage.setItem('finely.open',String(Date.now()-61000))");
await A.s("Page.reload");
await sl(1000);
await A.until("document.querySelector('dialog.lock[open]')");
ok("away for longer than a minute locks", await locked());
for (let i = 0; i < 5; i++) await type("3333");
ok("after five wrong tries it waits", (await A.ev("return document.querySelector('.lock').innerText")).includes("چند بار اشتباه"));
await type("2580");
ok("also for the right PIN", await locked());
await A.s("Page.reload");
await sl(1000);
await A.until("document.querySelector('dialog.lock[open]')");
ok("and after a reload", (await A.ev("return document.querySelector('.lock').innerText")).includes("چند بار اشتباه"));

// Forgotten: out of the account. Cutting the network must not turn that into a way in.
await A.ev("[...document.querySelectorAll('.lock button')].find(b=>b.innerText.includes('یادم نیست')).click()");
await A.s("Network.enable");
await A.s("Network.setBlockedURLs", { urls: ["*localhost:3988*"] });
await A.ev("[...document.querySelectorAll('.lock button')].find(b=>b.innerText.includes('خروج از حساب')).click()");
await A.until("location.pathname==='/'", "back on the first page");
await A.s("Network.setBlockedURLs", { urls: [] });
ok("the lock goes", (await A.ev("return localStorage.getItem('finely.lock')")) === null);
await A.s("Page.navigate", { url: "http://localhost:3987/app" });
await A.until("location.pathname==='/login'", "the login is asked for");
ok("and the login with it", !(await A.ev("return document.cookie")).includes("sb-"));
A.close();
done();
