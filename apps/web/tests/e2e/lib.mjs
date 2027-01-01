import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
export const sl = (ms) => new Promise((r) => setTimeout(r, ms));
export const base = "http://localhost:3987";
export const sql = (q) => execFileSync("docker", ["exec", "-i", "finely-test-db", "psql", "-U", "postgres", "-qAt", "-v", "ON_ERROR_STOP=1"], { input: q }).toString().trim();
const CHROME = process.env.CHROME ?? (process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "google-chrome");
/** Pictures of failures and of pages worth a look. */
export const out = path.join(import.meta.dirname, "out");
fs.mkdirSync(out, { recursive: true });
process.chdir(out); // what a test writes lands here, out of version control
export const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "finely-e2e-"));
const running = new Set();
process.on("exit", () => {
  for (const chrome of running) chrome.kill("SIGKILL");
  try {
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {}
});
/** One headless Chrome with a clean profile, driven over its debugging port. */
export async function browser(name, port, w = 1280, dark = false) {
  const c = spawn(
    CHROME,
    [
      "--headless=new",
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${path.join(tmp, name)}`,
      "--hide-scrollbars",
      `--window-size=${Math.max(w, 500)},1100`,
      "--disable-backgrounding-occluded-windows",
      "--disable-renderer-backgrounding",
      "--no-first-run",
      "--disable-save-password-bubble",
      "--disable-features=PasswordLeakDetection,PasswordManagerOnboarding",
      "--enable-automation",
      ...(process.env.CI ? ["--no-sandbox"] : []),
      "about:blank",
    ],
    { stdio: "ignore" },
  );
  running.add(c);
  let l;
  for (let i = 0; i < 100 && !l; i++) {
    await sl(200);
    try {
      l = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === "page");
    } catch {}
  }
  const ws = new WebSocket(l.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let n = 0;
  const w8 = {};
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) w8[m.id]?.(m.result || m.error);
    if (m.method === "Runtime.exceptionThrown" && /React error #4(18|23|25)/.test(m.params.exceptionDetails.exception?.description ?? "")) ok(`[${name}] the page starts the way the server drew it`, false, "hydration");
    if (m.method === "Runtime.exceptionThrown") console.log(`[${name}] EXC`, (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).slice(0, 400));
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error")
      console.log(
        `[${name}] console.error`,
        m.params.args
          .map((a) => a.value || a.description || JSON.stringify(a.preview?.properties?.map((p) => p.name + "=" + p.value)))
          .join(" ")
          .slice(0, 300),
      );
  };
  /** Runs something inside the site's service worker. */
  const worker = async (expression) => {
    const target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((item) => item.type === "service_worker" && item.url.startsWith(base));
    const socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve) => (socket.onopen = resolve));
    const answer = new Promise((resolve) => (socket.onmessage = (event) => resolve(JSON.parse(event.data).result)));
    socket.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression } }));
    await answer;
    socket.close();
  };
  const s = (method, params = {}) =>
    new Promise((r, j) => {
      const t = setTimeout(() => j(Error(`[${name}] no answer: ${method} ${JSON.stringify(params).slice(0, 160)}`)), 20000);
      w8[++n] = (v) => {
        clearTimeout(t);
        r(v);
      };
      ws.send(JSON.stringify({ id: n, method, params }));
    });
  const ev = async (x) => {
    const r = await s("Runtime.evaluate", { expression: `(async()=>{${x}})()`, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw Error(name + ": " + x.slice(0, 120) + " → " + r.exceptionDetails.exception?.description?.slice(0, 200));
    return r.result.value;
  };
  await s("Runtime.enable");
  await s("Page.enable");
  await s("Emulation.setDeviceMetricsOverride", { width: w, height: 900, deviceScaleFactor: 1, mobile: w < 600 });
  await s("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }] });
  const until = async (x, what = x) => {
    for (let i = 0; i < 60; i++) {
      try {
        const v = await ev(`const v=await (${x});return v instanceof Node?true:v`);
        if (v) return v;
      } catch {}
      await sl(120);
    }
    throw Error(`[${name}] timeout: ${what}\n` + (await ev("return document.body.innerText")).slice(0, 500));
  };
  const scope = "(document.querySelector('dialog[open]')||document)";
  // By its words, or by its spoken name when it only shows an icon, like the plus of the phone's bar.
  const click = async (t) => {
    const all = `[...${scope}.querySelectorAll('button,a,summary')].filter(b=>!b.disabled&&b.offsetParent)`;
    const found = `(${all}.find(b=>b.innerText.trim().startsWith(${JSON.stringify(t)}))||${all}.find(b=>b.ariaLabel===${JSON.stringify(t)}))`;
    await until(found, "click " + t);
    await ev(`${found}.click()`);
    await sl(150);
  };
  const fill = async (label, v) => {
    const f = `[...${scope}.querySelectorAll('.field')].find(f=>f.offsetParent&&f.firstElementChild.innerText.startsWith(${JSON.stringify(label)}))`;
    const q = f + "?.querySelector('[role=combobox],input:not([type=hidden]),textarea')";
    await until(q + "!=null", "field " + label);
    if (await ev(`return ${q}.role==='combobox'`)) {
      const val = { weekly: "هر هفته", monthly: "هر ماه", yearly: "هر سال" }[v] ?? v;
      await ev(q + ".click()");
      await until("document.querySelector('.select__list')", "list " + label);
      await ev(`const o=[...document.querySelectorAll('.select__list [role=option]')].find(o=>o.innerText.trim().startsWith(${JSON.stringify(val)}));if(!o)throw Error('no option '+${JSON.stringify(val)});o.click()`);
      await until("!document.querySelector('.select__list')", "list closes");
    } else await ev(`const e=${q};Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value').set.call(e,${JSON.stringify(v)});e.dispatchEvent(new Event('input',{bubbles:true}))`);
    await sl(60);
  };
  const go = async (p) => {
    await ev("window.__old=1");
    await s("Page.navigate", { url: base + p });
    await sl(300);
    await until("!window.__old&&document.readyState==='complete'&&!document.querySelector('[aria-busy=true]')", "load " + p);
    await sl(250);
  };
  const text = () => ev("return (document.querySelector('.content')||document.body).innerText.replace(/\\s*\\n\\s*/g,' | ')");
  /** `view` takes only what is on the screen: an open dialog moves when the whole page is taken. */
  const shot = async (f, view) => {
    const h = view ? 0 : Math.min(2600, await ev("return document.documentElement.scrollHeight"));
    // Chrome sometimes draws a right-to-left page shifted sideways in this mode, so only long pages use it.
    const x = await s("Page.captureScreenshot", { format: "png", captureBeyondViewport: h > 900, clip: { x: 0, y: 0, width: w, height: view ? await ev("return innerHeight") : Math.max(900, h), scale: 1 } });
    fs.writeFileSync(path.join(out, f + ".png"), Buffer.from(x.data, "base64"));
    const o = await ev("return document.documentElement.scrollWidth-innerWidth");
    if (o > 0) console.log(`[${name}] OVERFLOW ${f} ${o}px`);
  };
  /** Makes an account through the real pages and lands on the overview. */
  const signup = async (email, name = "کاربر") => {
    sql(`delete from auth.users where email='${email}'`);
    await go("/signup");
    await ev(`document.querySelector('[name=email]').value='${email}';document.querySelector('[name=password]').value='password1';document.querySelector('form').requestSubmit()`);
    await until("location.pathname==='/onboarding'");
    await fill("چه صدایت", name);
    await click("شروع کن");
    await until("location.pathname.startsWith('/app')&&document.querySelector('.content > :nth-child(2)')");
  };
  const closed = () => until("!document.querySelector('dialog[open]')", "dialog closes");
  const login = async (e, p = "password1") => {
    await go("/login");
    await ev(`document.querySelector('[name=email]').value='${e}';document.querySelector('[name=password]').value='${p}';document.querySelector('form').requestSubmit()`);
    await sl(700);
    await until("document.readyState==='complete'");
  };
  return {
    ev,
    until,
    click,
    fill,
    go,
    text,
    shot,
    closed,
    login,
    signup,
    worker,
    s,
    close() {
      ws.close();
      running.delete(c);
      c.kill();
    },
  };
}
let failed = 0;
export const ok = (n, c, d = "") => {
  if (!c) failed++;
  console.log(c ? "PASS" : "FAIL", n, c ? "" : d);
};
export const done = () => {
  console.log(failed ? `${failed} FAILED` : "ALL PASS");
  process.exit(failed ? 1 : 0);
};
