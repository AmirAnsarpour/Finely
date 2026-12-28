import { loadCheques } from "@/lib/cheques";
import { loadPeople } from "@/lib/people";
import { reminderFor } from "@/lib/push-messages";
import { dueDate, loadInstallments, type Installment } from "@/lib/plans";
import { shiftDay, today } from "@/lib/dates";
import { isMissing, UserError } from "@/lib/errors";
import { currentUserId } from "@/lib/finance";
import { loadOpenAccounts, loadRecurring, pendingOf } from "@/lib/recurring";
import { createClient } from "@/lib/supabase/client";

/** Kept on this device only: the permission to notify belongs to one browser. `shown` is the last day a reminder appeared; with `push` the server sends them, also while Finely is closed. */
export type Reminder = { days: number; shown?: string; push?: boolean };
type Price = (amount: number) => string;
const key = (uid: string) => `finely.reminders.${uid}`;
const save = (uid: string, value: Reminder) => localStorage.setItem(key(uid), JSON.stringify(value));
const read = (uid: string): Reminder | null => { try { const value = JSON.parse(localStorage.getItem(key(uid)) ?? "null"); return typeof value?.days === "number" ? value : null; } catch { return null; } };
const worker = async () => { await navigator.serviceWorker.register("/sw.js"); return navigator.serviceWorker.ready; };

export const canNotify = () => "Notification" in window && "serviceWorker" in navigator;
export const canPush = () => canNotify() && "PushManager" in window && Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY);
export const loadReminder = async () => canNotify() && Notification.permission === "granted" ? read(await currentUserId()) : null;
export async function turnOff() { const uid = await currentUserId(); await dropPush(); localStorage.removeItem(key(uid)); }
export async function turnOn(days: number, price: Price) {
  // Asked before anything else is awaited: Safari only allows the question straight after a click.
  if (await Notification.requestPermission() !== "granted") throw new UserError("مرورگر اجازهٔ اعلان نداد. از تنظیمات سایت در مرورگرت اعلان را باز کن و دوباره بزن.");
  const push = await subscribe(days); await notify("یادآور روشن شد", "سررسیدهای نزدیک را همین‌طور خبر می‌دهیم.", "/app/installments"); save(await currentUserId(), { days, push });
  await remind(price);
}

/** False when this server or browser cannot push; reminders then only appear while Finely is open. */
async function subscribe(days: number) {
  if (!canPush()) return false;
  const manager = (await worker()).pushManager; const options = { userVisibleOnly: true, applicationServerKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY };
  // Fails, or never answers, where the browser's own push service is out of reach; also once after the key of the server was changed.
  const asked = manager.subscribe(options).catch(async () => { await (await manager.getSubscription())?.unsubscribe(); return manager.subscribe(options); }).catch(() => null); const subscription = await Promise.race([asked, new Promise<null>((resolve) => setTimeout(resolve, 8_000, null))]);
  if (!subscription) return false;
  const { endpoint, keys } = subscription.toJSON(); const saved = await createClient().rpc("finely_save_push", { p_endpoint: endpoint, p_p256dh: keys?.p256dh, p_auth: keys?.auth, p_days: days });
  if (!saved.error) return true;
  await subscription.unsubscribe(); if (isMissing(saved.error)) return false; throw saved.error;
}
/** Also on signing out: the next person at this browser must not get someone else's reminders. If the row stays, the sender finds the address gone and removes it. */
export async function dropPush() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
  const subscription = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription(); if (!subscription) return;
  await subscription.unsubscribe(); await createClient().from("push_subscriptions").delete().eq("endpoint", subscription.endpoint);
}

async function notify(title: string, body: string, url: string) {
  await (await worker()).showNotification(title, { body, tag: "finely-due", icon: "/apple-icon.png", lang: "fa", dir: "rtl", data: { url } });
}

/** One notification a day at most, listing everything close. */
export async function remind(price: Price) {
  if (!canNotify() || Notification.permission !== "granted" || !Object.keys(localStorage).some((name) => name.startsWith(key("")))) return;
  const uid = await currentUserId(); const setting = read(uid); if (!setting || setting.shown === today()) return;
  if (setting.push && await (await worker()).pushManager.getSubscription()) return; // the server does it
  const [installments, rules, accounts, people, cheques] = await Promise.all([loadInstallments(), loadRecurring(), loadOpenAccounts(), loadPeople(), loadCheques()]);
  const message = reminderFor({ installments, people: people ?? [], cheques: cheques ?? [], waiting: pendingOf(rules ?? [], accounts).map(({ rule }) => rule) }, setting.days, today(), price); if (!message) return;
  await notify(message.title, message.body, message.url);
  save(uid, { ...setting, shown: today() });
}

const escape = (text: string) => text.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");
/** Calendar files allow 75 bytes a line, and a Persian letter takes two. */
function fold(line: string) {
  const parts: string[] = []; let part = ""; let size = 0;
  for (const letter of line) { const bytes = new TextEncoder().encode(letter).length; if (size + bytes > 74) { parts.push(part); part = ""; size = 1; } part += letter; size += bytes; }
  return [...parts, part].join("\r\n ");
}
/** Every unpaid instalment from today on, for the phone's own calendar. The ids are stable, so importing a newer file updates the events. */
export function calendarFile(items: Installment[], days: number, price: Price) {
  const compact = (date: string) => date.replaceAll("-", ""); const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, "");
  // All-day events start at midnight; the alarm rings at nine in the morning, `days` days earlier.
  const trigger = days ? `-PT${days * 24 - 9}H` : "PT9H";
  const events = items.flatMap((item) => {
    const paid = new Set(item.installment_payments.filter((row) => row.paid_on).map((row) => row.installment_number));
    return Array.from({ length: item.total_installments }, (_, index) => index + 1).filter((number) => !paid.has(number)).map((number) => ({ number, due: dueDate(item, number) })).filter(({ due }) => due >= today()).flatMap(({ number, due }) => {
      const title = escape(`قسط ${item.name} · ${price(Number(item.monthly_amount))}`);
      return ["BEGIN:VEVENT", `UID:${item.id}-${number}@finely`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${compact(due)}`, `DTEND;VALUE=DATE:${compact(shiftDay(due, 1))}`, `SUMMARY:${title}`, `DESCRIPTION:${escape(`قسط ${number} از ${item.total_installments}${item.creditor ? ` · ${item.creditor}` : ""}`)}`, "TRANSP:TRANSPARENT", "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${title}`, `TRIGGER:${trigger}`, "END:VALARM", "END:VEVENT"];
    });
  });
  return [...["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Finely//Installments//FA", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:اقساط Finely"], ...events, "END:VCALENDAR"].map(fold).join("\r\n") + "\r\n";
}
