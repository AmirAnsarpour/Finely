import { addMonths, shiftDay, today, type Calendar } from "@/lib/dates";
import { isMissing, must } from "@/lib/errors";
import { active, currentUserId, fetchAll, type Account, type TransactionType } from "@/lib/finance";
import { dataChanged } from "@/lib/changes";
import { daysUntil } from "@/lib/plans";
import { fromStart } from "@/lib/start";
import { createClient } from "@/lib/supabase/client";

export type Frequency = "weekly" | "monthly" | "yearly";
export const FREQUENCIES: Record<Frequency, string> = { weekly: "هر هفته", monthly: "هر ماه", yearly: "هر سال" };
export type Recurring = { id: string; transaction_type: TransactionType; amount: number; account_id: string | null; to_account_id: string | null; category_id: string | null; note: string; tags: string[]; frequency: Frequency; calendar_type: Calendar; start_on: string; next_on: string; end_on: string | null; auto: boolean; paused: boolean };
/** A start further back than this many occurrences is more likely a wrong date than a wish. */
export const MAX_PAST = 120;
export const TOO_OLD = "تاریخ خیلی عقب است و بیش از ۱۲۰ نوبت گذشته می‌سازد. تاریخ نزدیک‌تری انتخاب کن.";
type Schedule = Pick<Recurring, "frequency" | "calendar_type" | "start_on">;

/** Null when the database does not know recurring transactions yet, so every other page keeps working. */
export const loadRecurring = () => fromStart<Recurring[] | null>((shared) => shared.recurring, async () => {
  const db = createClient();
  try {
    return await fetchAll<Recurring>((from, to) => db.from("recurring_transactions").select("id,transaction_type,amount,account_id,to_account_id,category_id,note,tags,frequency,calendar_type,start_on,next_on,end_on,auto,paused", { count: "exact" }).order("next_on").order("id").range(from, to));
  } catch (error) { if (isMissing(error)) return null; throw error; }
});

/** Always counted from the start, never from the previous occurrence: one short month must not move all the later ones. */
const occurrence = ({ frequency, calendar_type, start_on }: Schedule, index: number) => frequency === "weekly" ? shiftDay(start_on, index * 7) : addMonths(start_on, frequency === "yearly" ? index * 12 : index, calendar_type);
/** The first occurrence later than a day. */
export function nextAfter(rule: Schedule, date: string) {
  let index = Math.max(0, Math.floor((daysUntil(date) - daysUntil(rule.start_on)) / { weekly: 7, monthly: 31, yearly: 366 }[rule.frequency]));
  while (occurrence(rule, index) <= date) index++;
  return occurrence(rule, index);
}
export const isOver = (rule: Recurring) => rule.end_on !== null && rule.next_on > rule.end_on;
/** Occurrences up to today that are neither recorded nor skipped, oldest first. */
export function dueDates(rule: Schedule & Pick<Recurring, "next_on" | "end_on" | "paused">, limit = Infinity) {
  const dates: string[] = []; const now = today();
  if (!rule.paused) for (let date = rule.next_on; date <= now && (!rule.end_on || date <= rule.end_on) && dates.length < limit; date = nextAfter(rule, date)) dates.push(date);
  return dates;
}

export const loadOpenAccounts = () => fromStart<Pick<Account, "id" | "archived_at">[]>((shared) => shared.accounts, () => createClient().from("accounts").select("id,archived_at").limit(1000).then((result) => must(result) as Pick<Account, "id" | "archived_at">[]) as Promise<Pick<Account, "id" | "archived_at">[]>);
/** A rule whose account is archived or gone cannot record by itself: the user has to choose another account. */
const hasAccounts = (rule: Recurring, accounts: Pick<Account, "id" | "archived_at">[]) => { const usable = new Set(active(accounts).map((item) => item.id)); return usable.has(rule.account_id ?? "") && (rule.transaction_type !== "transfer" || usable.has(rule.to_account_id ?? "")); };
export type Pending = { rule: Recurring; date: string; count: number };
/** What waits for the user's yes: one entry per rule, for its oldest open occurrence. */
export const pendingOf = (rules: Recurring[], accounts: Pick<Account, "id" | "archived_at">[]): Pending[] => rules.filter((rule) => !rule.auto || !hasAccounts(rule, accounts)).flatMap((rule) => { const dates = dueDates(rule); return dates.length ? [{ rule, date: dates[0], count: dates.length }] : []; });

/** Moves a rule past `date`, unless another tab already did. */
export async function moveOn(rule: Recurring, date: string) {
  must(await createClient().from("recurring_transactions").update({ next_on: nextAfter(rule, date) }).eq("id", rule.id).eq("next_on", rule.next_on));
}
export type Occurrence = { transaction_type: TransactionType; amount: number; account_id: string | null; to_account_id: string | null; category_id: string | null; note: string; tags: string[]; occurred_on: string; recurring_on: string };
/** Records occurrences first and moves the rule on after. If it stops in between, the next try finds the rows already there. */
export async function record(rule: Recurring, rows: Occurrence[]) {
  const user_id = await currentUserId();
  must(await createClient().from("transactions").upsert(rows.map((row) => ({ ...row, user_id, recurring_id: rule.id })), { onConflict: "recurring_id,recurring_on", ignoreDuplicates: true }));
  await moveOn(rule, rows[rows.length - 1].recurring_on);
}

let last: Promise<void> = Promise.resolve();
export async function saveRule(rule: Recurring) { must(await createClient().from("recurring_transactions").upsert({ ...rule, user_id: await currentUserId() }, { onConflict: "id" })); }
/** Records everything due on automatic rules. Runs when the app is opened: there is no server job. Calls wait for each other, so a rule saved meanwhile is not missed. */
export function recordDue() {
  return last = last.catch(() => { /* reported to that caller */ }).then(async () => {
    const [rules, accounts] = await Promise.all([loadRecurring(), loadOpenAccounts()]);
    let changed = false; let failure: unknown;
    for (const rule of rules ?? []) {
      try {
        const dates = rule.auto && hasAccounts(rule, accounts) ? dueDates(rule) : []; if (!dates.length) continue;
        const { transaction_type, amount, account_id, to_account_id, category_id, note, tags } = rule;
        await record(rule, dates.map((date) => ({ transaction_type, amount, account_id, to_account_id, category_id, note, tags, occurred_on: date, recurring_on: date }))); changed = true;
      } catch (error) { failure ??= error; } // one broken rule must not hold up the others
    }
    if (changed) dataChanged();
    if (failure) throw failure;
  });
}

/** Roughly what a rule adds up to in a month. */
export const perMonth = (rule: Recurring) => Number(rule.amount) * { weekly: 365.25 / 12 / 7, monthly: 1, yearly: 1 / 12 }[rule.frequency];
