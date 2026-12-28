import "server-only";
import { createHash, createHmac } from "node:crypto";
import { sendNotification } from "web-push";
import { scrub } from "@/lib/monitor";
import { serviceClient } from "./service";

/** Who may see /app/health and is told about errors. Ids, not email addresses: an address can be claimed by whoever signs up with it first. */
export const adminIds = () => (process.env.ADMIN_USER_IDS ?? "").split(",").map((id) => id.trim()).filter((id) => /^[0-9a-f-]{36}$/i.test(id));

/** The visitor's address as the host reports it. Vercel overwrites this header, so a visitor cannot choose it. */
export const addressOf = (headers: Headers) => headers.get("x-real-ip") ?? headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "";
/** A name for a counter that cannot be turned back into the address or email it stands for. */
const hidden = (value: string) => createHmac("sha256", process.env.SUPABASE_SECRET_KEY ?? "").update(value.toLowerCase()).digest("hex").slice(0, 32);
/** False when this address or email has tried too often. Lets everyone through when the counter itself does not answer: a broken guard must not lock the door. */
export async function allowed(what: string, value: string, limit: number, seconds: number) {
  const db = value ? serviceClient() : null; if (!db) return true;
  try { const { data, error } = await db.rpc("finely_take", { p_key: `${what}/${hidden(value)}`, p_limit: limit, p_seconds: seconds }); return error ? true : data !== false; } catch { return true; }
}

const lastAlert = new Map<string, number>();
/** Tells the admins, on their own phones if they turned reminders on, and at ALERT_WEBHOOK_URL if there is one. */
async function alert(text: string) {
  const { ALERT_WEBHOOK_URL: hook, VAPID_PRIVATE_KEY: privateKey, VAPID_SUBJECT: subject, NEXT_PUBLIC_VAPID_PUBLIC_KEY: publicKey } = process.env; const jobs: Promise<unknown>[] = [];
  if (hook) {
    const url = new URL(hook); const telegram = url.hostname === "api.telegram.org"; if (telegram) url.searchParams.set("text", text);
    jobs.push(fetch(url, telegram ? { signal: AbortSignal.timeout(8_000) } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }), signal: AbortSignal.timeout(8_000) }));
  }
  const admins = adminIds(); const db = serviceClient();
  if (admins.length && db && privateKey && subject && publicKey) jobs.push((async () => {
    const { data } = await db.from("push_subscriptions").select("endpoint,p256dh,auth").in("user_id", admins);
    await Promise.allSettled((data ?? []).map((to) => sendNotification({ endpoint: to.endpoint, keys: { p256dh: to.p256dh, auth: to.auth } }, JSON.stringify({ title: "Finely: خطای تازه", body: text, url: "/app/health" }), { vapidDetails: { subject, publicKey, privateKey }, TTL: 3_600, timeout: 8_000 })));
  })());
  for (const result of await Promise.allSettled(jobs)) if (result.status === "rejected") console.error({ service: "finely", feature: "alert", error: String(result.reason).slice(0, 200) });
}

type Problem = { source: "browser" | "server"; code: string; message: string; path: string };
/** Counts an error and tells the admins when it is news. Never throws. */
export async function record({ source, code, message, path }: Problem) {
  try {
    const clean = { code: code.replace(/[^\w.-]/g, "").slice(0, 40) || "ERROR", message: scrub(message) || "-", path: path.split(/[?#]/)[0].replace(/[0-9a-f-]{20,}/gi, "ID").slice(0, 120) || "/" };
    const print = createHash("sha256").update(`${source}/${clean.code}/${clean.message}`).digest("hex").slice(0, 32); const text = `${source === "browser" ? "مرورگر" : "سرور"} · ${clean.code} · ${clean.path}\n${clean.message}`;
    if (source === "server") console.error({ service: "finely", ...clean });
    const db = serviceClient(); const result = db && await db.rpc("finely_log_error", { p_fingerprint: print, p_source: source, p_code: clean.code, p_message: clean.message, p_path: clean.path });
    if (result && !result.error) { if (result.data) await alert(text); return; }
    // The database is the thing that is broken, or was never updated. Then this server remembers by itself what it already told.
    if (!db || result?.error.code?.startsWith("PGRST2")) return;
    if ((lastAlert.get("database") ?? 0) > Date.now() - 1_800_000) return; lastAlert.set("database", Date.now()); await alert(`دیتابیس جواب نمی‌دهد.\n${text}`);
  } catch (error) { console.error({ service: "finely", feature: "watch", error: String(error).slice(0, 200) }); }
}
