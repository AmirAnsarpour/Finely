// Shows reminders, takes in a message shared from the phone, and opens the app without internet.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

// The empty frame of a page is the same for everyone and holds nothing personal, so it can stay here. The data itself is kept by the app (lib/start.ts, lib/outbox.ts).
const PAGES = "finely-pages"; const FILES = "finely-files"; const MAX_FILES = 400; const PATIENCE = 5000; const DAY = 86_400_000;
const FRAMES = new Set(["", "/accounts", "/budgets", "/categories", "/cheques", "/goals", "/insights", "/installments", "/investments", "/people", "/recurring", "/reports", "/settings", "/spaces", "/transactions"].map((path) => `/app${path}`));
const frameOf = (url) => url.origin === self.location.origin && FRAMES.has(url.pathname.replace(/\/$/, "")) ? url.pathname.replace(/\/$/, "") : null;
/** Files with a hash in their name never change. A development server does not say so, and is left alone. */
const lasts = (response) => response.ok && response.type === "basic" && /immutable/.test(response.headers.get("cache-control") ?? "");
async function fileOf(request) {
  const cache = await caches.open(FILES); const hit = await cache.match(request); if (hit) return hit;
  const response = await fetch(request); if (lasts(response)) await cache.put(request, response.clone()).catch(() => {}); return response;
}
async function savePage(path, response) {
  // A page that sent the visitor elsewhere, such as to the login, is not this page.
  if (!response.ok || response.redirected || !/text\/html/.test(response.headers.get("content-type") ?? "")) return;
  const html = await response.text(); const names = [...new Set(html.match(/\/_next\/static\/[^"'\\\s)<>]+/g) ?? [])];
  const saved = await Promise.all(names.map((name) => fileOf(new Request(name)).then((file) => file.ok && lasts(file), () => false)));
  if (!names.length || !saved.every(Boolean)) return; // half a page is worse than none
  await (await caches.open(PAGES)).put(path, new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "x-saved": String(Date.now()) } }));
  const files = await caches.open(FILES); const all = await files.keys(); await Promise.all(all.slice(0, Math.max(0, all.length - MAX_FILES)).map((request) => files.delete(request)));
}
async function openPage(event, path) {
  const kept = () => caches.open(PAGES).then(async (cache) => await cache.match(path) ?? await cache.match("/app"));
  const answer = fetch(event.request); event.waitUntil(answer.then((response) => response.type === "basic" ? savePage(path, response.clone()) : undefined).catch(() => {}));
  // A line that is there but does not move is the usual kind of "no internet".
  const late = new Promise((resolve) => setTimeout(resolve, PATIENCE)).then(kept);
  try { return await Promise.race([answer, late.then((page) => page ?? answer)]); } catch (error) { const page = await kept(); if (page) return page; throw error; }
}
// Moving inside the app loads no new document, so the app says which page to keep.
self.addEventListener("message", (event) => {
  if (event.data?.type !== "keep") return;
  event.waitUntil((async () => {
    const cache = await caches.open(PAGES);
    for (const path of new Set(["/app", "/app/transactions", ...event.data.paths ?? []])) {
      if (!FRAMES.has(path)) continue; const old = Number((await cache.match(path))?.headers.get("x-saved") ?? 0); if (Date.now() - old < DAY) continue;
      await fetch(path, { credentials: "same-origin" }).then((response) => savePage(path, response)).catch(() => {});
    }
  })());
});
self.addEventListener("fetch", (event) => {
  const { request } = event; if (request.method !== "GET") return; const url = new URL(request.url); if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/_next/static/")) return event.respondWith(fileOf(request));
  const path = request.mode === "navigate" ? frameOf(url) : null; if (path) event.respondWith(openPage(event, path));
});
self.addEventListener("push", (event) => {
  const { title, body, url } = event.data?.json() ?? { title: "Finely" };
  event.waitUntil(self.registration.showNotification(title, { body, tag: "finely-due", icon: "/apple-icon.png", lang: "fa", dir: "rtl", data: { url } }));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url ?? "/app", self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window" });
    const open = windows.find((client) => client.url === url) ?? windows[0];
    if (!open) return self.clients.openWindow(url);
    await open.focus(); if (open.url !== url) await open.navigate(url);
  })());
});
// "Share → Finely" on a bank message. It is caught here, on the phone, and handed to the page; it never goes to the server.
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "POST" || new URL(event.request.url).pathname !== "/app/share") return;
  event.respondWith((async () => {
    const form = await event.request.formData(); const text = [form.get("title"), form.get("text")].filter((part) => typeof part === "string" && part).join("\n").slice(0, 2000);
    await (await caches.open("finely-share")).put("/shared-text", new Response(text)); return Response.redirect("/app?shared=1", 303);
  })());
});
