import { timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { connection, type NextRequest } from "next/server";
import { sendNotification } from "web-push";
import type { Cheque } from "@/lib/cheques";
import { isMissing, must } from "@/lib/errors";
import { fetchAll } from "@/lib/finance";
import type { Person } from "@/lib/people";
import type { Installment } from "@/lib/plans";
import { reminderFor, type Message, type Waiting } from "@/lib/push-messages";
import { getSupabaseConfig } from "@/lib/supabase/config";

export const maxDuration = 300;
const BATCH = 100; const AT_ONCE = 25; const BUDGET = 240_000;
type Subscription = { id: string; user_id: string; endpoint: string; p256dh: string; auth: string; days: number };
type Owned<T> = T & { user_id: string };

const allowed = (header: string | null, secret: string) => { const given = Buffer.from(header ?? ""); const wanted = Buffer.from(`Bearer ${secret}`); return given.length === wanted.length && timingSafeEqual(given, wanted); };
const group = <T extends { user_id: string }>(rows: T[]) => { const groups = new Map<string, T[]>(); for (const row of rows) { const list = groups.get(row.user_id); if (list) list.push(row); else groups.set(row.user_id, [row]); } return groups; };

/** Called once a day by the scheduler (vercel.json). A second call on the same day goes on with whoever is left and sends nothing twice. */
export async function GET(request: NextRequest) {
  await connection();
  const { CRON_SECRET, VAPID_PRIVATE_KEY, VAPID_SUBJECT, SUPABASE_SECRET_KEY, NEXT_PUBLIC_VAPID_PUBLIC_KEY } = process.env;
  if (!CRON_SECRET || !allowed(request.headers.get("authorization"), CRON_SECRET)) return Response.json({ error: "unauthorized" }, { status: 401 });
  if (!VAPID_PRIVATE_KEY || !VAPID_SUBJECT || !SUPABASE_SECRET_KEY || !NEXT_PUBLIC_VAPID_PUBLIC_KEY) return Response.json({ error: "push is not configured" }, { status: 503 });
  const vapidDetails = { subject: VAPID_SUBJECT, publicKey: NEXT_PUBLIC_VAPID_PUBLIC_KEY, privateKey: VAPID_PRIVATE_KEY };
  const db = createClient(getSupabaseConfig().url, SUPABASE_SECRET_KEY, { db: { schema: "finely" }, auth: { persistSession: false, autoRefreshToken: false } });
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran" }).format(new Date()); const begin = Date.now(); const count = { sent: 0, failed: 0, gone: 0 }; let after = "00000000-0000-0000-0000-000000000000";

  async function messages(subscriptions: Subscription[]) {
    const users = [...new Set(subscriptions.map((item) => item.user_id))]; const exact = { count: "exact" } as const;
    const [installments, people, cheques, rules, settings] = await Promise.all([
      fetchAll<Owned<Installment>>((from, to) => db.from("installments").select("id,user_id,name,creditor,monthly_amount,total_installments,start_on,color,note,installment_payments(installment_number,paid_on)", exact).in("user_id", users).order("id").range(from, to)),
      fetchAll<Owned<Person>>((from, to) => db.from("people").select("id,user_id,name,note,color,person_entries(id,direction,amount,occurred_on,due_on,account_id,note,created_at)", exact).in("user_id", users).order("id").range(from, to)),
      fetchAll<Owned<Cheque>>((from, to) => db.from("cheques").select("id,user_id,direction,amount,due_on,party,status", exact).in("user_id", users).eq("status", "open").order("id").range(from, to)).catch((error) => { if (isMissing(error)) return []; throw error; }),
      fetchAll<Owned<Waiting> & { next_on: string; end_on: string | null }>((from, to) => db.from("recurring_transactions").select("id,user_id,note,amount,next_on,end_on", exact).in("user_id", users).eq("auto", false).eq("paused", false).lte("next_on", today).order("id").range(from, to)),
      fetchAll<{ user_id: string; currency_code: string }>((from, to) => db.from("user_settings").select("user_id,currency_code", exact).in("user_id", users).order("user_id").range(from, to)),
    ]);
    const mine = { installments: group(installments), people: group(people), cheques: group(cheques), waiting: group(rules.filter((rule) => !rule.end_on || rule.next_on <= rule.end_on)) }; const rial = new Set(settings.filter((item) => item.currency_code === "IRR").map((item) => item.user_id)); const whole = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 0 });
    return subscriptions.flatMap((to) => { const inRial = rial.has(to.user_id); const message = reminderFor({ installments: mine.installments.get(to.user_id) ?? [], people: mine.people.get(to.user_id) ?? [], cheques: mine.cheques.get(to.user_id) ?? [], waiting: mine.waiting.get(to.user_id) ?? [] }, to.days, today, (amount) => `${whole.format(amount / (inRial ? 1 : 10))} ${inRial ? "ریال" : "تومان"}`); return message ? [{ to, message }] : []; });
  }
  async function send(to: Subscription, message: Message): Promise<"sent" | "gone" | "failed"> {
    try { await sendNotification({ endpoint: to.endpoint, keys: { p256dh: to.p256dh, auth: to.auth } }, JSON.stringify(message), { vapidDetails, TTL: 43_200, timeout: 10_000 }); return "sent"; }
    catch (error) { const status = (error as { statusCode?: number }).statusCode; if (status === 404 || status === 410) return "gone"; console.error({ service: "finely", feature: "push", status, error: String(error).slice(0, 200) }); return "failed"; }
  }

  while (Date.now() - begin < BUDGET) {
    const batch = must(await db.from("push_subscriptions").select("id,user_id,endpoint,p256dh,auth,days").gt("id", after).or(`sent_on.is.null,sent_on.lt.${today}`).order("id").limit(BATCH)) as Subscription[];
    if (!batch.length) return Response.json({ ...count, more: false });
    after = batch[batch.length - 1].id; const ready = await messages(batch); if (!ready.length) continue;
    // Claimed before sending: if two runs overlap, only one of them gets the row back.
    const claimed = new Set((must(await db.from("push_subscriptions").update({ sent_on: today }).in("id", ready.map((item) => item.to.id)).or(`sent_on.is.null,sent_on.lt.${today}`).select("id")) as { id: string }[]).map((row) => row.id));
    const queue = ready.filter((item) => claimed.has(item.to.id)); const gone: string[] = []; const failed: string[] = [];
    await Promise.all(Array.from({ length: AT_ONCE }, async () => { for (let item = queue.pop(); item; item = queue.pop()) { const result = await send(item.to, item.message); count[result]++; if (result === "gone") gone.push(item.to.id); if (result === "failed") failed.push(item.to.id); } }));
    if (gone.length) must(await db.from("push_subscriptions").delete().in("id", gone));
    if (failed.length) must(await db.from("push_subscriptions").update({ sent_on: null }).in("id", failed)); // the next run tries again
  }
  return Response.json({ ...count, more: true });
}
