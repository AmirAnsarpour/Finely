import { setBusy } from "@/lib/busy";
import { monthKey, monthStart, shiftMonth, today, type Calendar } from "@/lib/dates";
import type { Cheque } from "@/lib/cheques";
import { isBusy, isMissing, UserError } from "@/lib/errors";
import type { Account, Budget, Category, Summary, Transaction } from "@/lib/finance";
import { addWaiting } from "@/lib/waiting";
import type { Arrival } from "@/lib/inbox";
import type { Investment } from "@/lib/investments";
import { reportSpeed } from "@/lib/monitor";
import { owner, readOutbox, rememberOwner } from "@/lib/outbox";
import type { Person } from "@/lib/people";
import type { Goal, Installment } from "@/lib/plans";
import type { Recurring } from "@/lib/recurring";
import { writes } from "@/lib/supabase/cached-fetch";
import { createClient } from "@/lib/supabase/client";

type Answer = {
  settings: { currency_code: string; calendar_type: Calendar; week_start_day: number; theme: string; dashboard: unknown; reserve: number; /** These three are missing on an older database. */ reserve_until?: string | null; quick_tab?: string | null; ai?: boolean } | null; name: string | null; summary: Summary; accounts: Account[]; categories: Category[]; budgets: Budget[]; goals: Goal[];
  installments: Installment[]; investments: Investment[]; recurring: Recurring[]; people: Person[]; /** The rest is missing on a database without the newest migration. */ cheques?: Cheque[]; inbox?: Arrival[]; latest: Transaction[]; /** Null when there are too many to send along. */ rows: Transaction[] | null;
};
/** What every page shares. `from` is the first day `rows` covers; `calendar` is what the sums are grouped by. */
export type Start = Answer & { from: string; calendar: Calendar; at: number };

const starts = new Map<string, string[]>();
/** First days of the months the database groups by. Anything outside comes back under its own date, so no range is ever wrong. */
export function monthStarts(calendar: Calendar) {
  const now = monthKey(today(), calendar); const key = `${calendar}/${now}`;
  if (!starts.has(key)) starts.set(key, Array.from({ length: 12 * 16 + 1 }, (_, index) => monthStart(shiftMonth(now, index - 12 * 15), calendar)));
  return starts.get(key)!;
}

const calendarKey = "finely.calendar"; const copyKey = "finely.start.";
const guess = (): Calendar => { try { return localStorage.getItem(calendarKey) === "gregorian" ? "gregorian" : "jalali"; } catch { return "jalali"; } };
export function rememberCalendar(calendar: Calendar) { try { localStorage.setItem(calendarKey, calendar); } catch { /* storage unavailable */ } }

// A copy of the last answer stays on this device, for when the server is overloaded or away. Signing out removes it.
function keepCopy(uid: string, value: Start) {
  try {
    const text = JSON.stringify(value); for (const key of Object.keys(localStorage)) if (key.startsWith(copyKey) && key !== copyKey + uid) localStorage.removeItem(key);
    if (text.length < 1_500_000) localStorage.setItem(copyKey + uid, text); else localStorage.removeItem(copyKey + uid);
  } catch { /* storage unavailable or full */ }
}
function readCopy(uid: string | undefined, calendar: Calendar): Start | null {
  try {
    const key = uid ? copyKey + uid : Object.keys(localStorage).find((name) => name.startsWith(copyKey)); const value = JSON.parse(localStorage.getItem(key ?? "") ?? "null") as Start | null;
    return value?.calendar === calendar ? value : null;
  } catch { return null; }
}
export function forgetCopies() { try { for (const key of Object.keys(localStorage)) if (key.startsWith(copyKey)) localStorage.removeItem(key); } catch { /* storage unavailable */ } }

const FRESH = 60_000;
let held: { key: string; writes: number; until: number; promise: Promise<Start | null> } | null = null;
let missing = false;
/** The next question goes to the server again. */
export const forgetStart = () => { held = null; };

/** Everything the pages share, in one request that all of them wait for together. Null when this database does not have the function yet. */
export async function start(calendar: Calendar = guess()): Promise<Start | null> { const value = await ask(calendar); return value && addWaiting(value, readOutbox()); }
function ask(calendar: Calendar): Promise<Start | null> {
  if (missing) return Promise.resolve(null);
  const key = `${calendar}/${today()}`; if (held?.key === key && held.writes === writes() && held.until > Date.now()) return held.promise;
  const entry = { key, writes: writes(), until: Date.now() + FRESH, promise: load(calendar) }; held = entry;
  entry.promise.then((value) => { if (value && value.at < Date.now() - FRESH) entry.until = Date.now() + 5_000; }, () => { entry.until = Date.now() + 3_000; });
  return entry.promise;
}

async function load(calendar: Calendar): Promise<Start | null> {
  const db = createClient(); const begin = performance.now(); let uid: string | undefined;
  try {
    const { data, error } = await db.auth.getSession(); if (error) throw error;
    if (!data.session) throw new UserError("نشستت منقضی شده است. دوباره وارد شو.");
    uid = data.session.user.id; rememberOwner(uid); const from = monthStart(shiftMonth(monthKey(today(), calendar), -1), calendar); const at = Date.now();
    const result = await db.rpc("finely_start", { p_starts: monthStarts(calendar), p_from: from }, { get: true });
    if (isMissing(result.error)) { missing = true; return null; }
    if (result.error) throw result.error;
    const value = { ...result.data as Answer, from, calendar, at }; setBusy(null); reportSpeed(performance.now() - begin); keepCopy(uid, value); return value;
  } catch (error) {
    if (!isBusy(error)) throw error;
    const copy = readCopy(uid ?? owner() ?? undefined, calendar); setBusy({ from: copy?.at ?? null }); reportSpeed(performance.now() - begin, true); if (!copy) throw error; return copy;
  }
}

/** One part of the shared answer, or its own request where that answer does not have it. */
export async function fromStart<T>(pick: (value: Start) => T | null | undefined, otherwise: () => Promise<T>): Promise<T> { const value = await start(); return (value && pick(value)) ?? otherwise(); }
