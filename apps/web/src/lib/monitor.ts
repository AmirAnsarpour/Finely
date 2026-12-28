/** Tells our own server that something broke in this browser. Never what the user wrote: no amounts, notes, names or addresses. */
const live = () => process.env.NODE_ENV === "production" && typeof window !== "undefined";
const sent = new Map<string, number>(); let total = 0;
/** Numbers, quoted text, addresses and ids go. What is left still says which error it was. */
export const scrub = (text: string) => text.replace(/https?:\/\/\S+/g, "URL").replace(/\S+@\S+/g, "EMAIL").replace(/[0-9a-f]{8}-[0-9a-f-]{20,}/gi, "ID").replace(/"[^"]*"|«[^»]*»|'[^']*'/g, "…").replace(/[\d۰-۹٠-٩]+/g, "#").replace(/[^\x20-\x7e…]+/g, "…").slice(0, 300);

function post(body: object) { void fetch("/api/pulse", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive: true }).catch(() => { /* never the reason for another error */ }); }
export function report(error: unknown, code?: string) {
  if (!live() || total >= 20) return;
  const { code: own, message = "", name = "" } = (error ?? {}) as { code?: string; message?: string; name?: string }; const kind = code ?? (own || name || "ERROR"); const text = scrub(message || String(error)); const key = `${kind}/${text}`;
  if ((sent.get(key) ?? 0) > Date.now() - 60_000) return;
  sent.set(key, Date.now()); total++; post({ kind: "error", code: String(kind), message: text, path: location.pathname });
}
/** How long the first answer took, once per opened page. */
let timed = false;
export function reportSpeed(ms: number, busy = false) { if (!live() || timed) return; timed = true; post({ kind: "speed", ms: Math.round(ms), busy }); }
