import { monthEnd, monthKey, shiftDay, shiftMonth, today, type Calendar } from "@/lib/dates";
import { active, balances, type Book, type Transaction } from "@/lib/finance";
import { CHEQUE_TAG } from "@/lib/cheques";
import { expected, usualDay, type Expected, type Plans } from "@/lib/forecast";
import { isOver, perMonth } from "@/lib/recurring";

/** Marks an instalment that was paid from an account. */
export const INSTALLMENT_TAG = "قسط";
/** Marks one sum that stands for everything the user did not write down. */
export const CATCH_UP_TAG = "ثبت‌نشده";
/** What someone chose to spend today. Bills were already set aside, and a catch-up belongs to many days. */
const isDaily = (row: Transaction) => row.transaction_type === "expense" && !row.recurring_id && !row.tags.includes(INSTALLMENT_TAG) && !row.tags.includes(CHEQUE_TAG) && !row.tags.includes(CATCH_UP_TAG);

export type Daily = {
  /** Money in accounts that can be spent, after what the user keeps aside. */ money: number;
  /** What may be spent on each day, today included, so that no day until the horizon ends below zero. */ rate: number;
  spent: number; left: number; /** The day that limits it. */ tight: string; payday: Expected | null; /** Set aside until that day. */ bills: number; usual: number; salary: number;
  events: Expected[]; until: string;
};

/** Everything in the accounts that can be spent. A credit card is not money. */
function spendable(book: Book) { const { byAccount } = balances(book); return active(book.accounts).reduce((sum, item) => item.account_type === "credit" ? sum : sum + byAccount.get(item.id)!, book.unassigned); }

/** A balance without what is kept aside. When that was touched already, nothing is left. */
export const besides = (total: number, kept: number) => total < 0 ? total : Math.max(0, total - kept);

/** Money that has not arrived is not counted: neither a late salary, nor what other people owe, nor a cheque that is not cleared. */
export function daily(book: Book, plans: Plans, rows: Transaction[], calendar: Calendar, reserve: number, now = today()): Daily {
  const money = spendable(book) - reserve;
  const incomes = plans.rules.filter((rule) => rule.transaction_type === "income" && !rule.paused && !isOver(rule)); const month = monthKey(now, calendar); const end = monthEnd(month, calendar);
  // With a known income the view goes well past it: a salary that rent eats the next day must not look like plenty.
  const until = incomes.length ? shiftDay(now, 45) : end < shiftDay(now, 7) ? monthEnd(shiftMonth(month, 1), calendar) : end;
  const events = expected(plans, until, now).filter((event) => event.amount < 0 || (event.income && !event.late && event.date > now));
  const spent = rows.reduce((sum, row) => row.occurred_on === now && isDaily(row) ? sum + Number(row.amount) : sum, 0);
  const { rate, day } = steady(money + spent, events, now, until, 1);
  return { money, rate, spent, left: rate - spent, tight: day, payday: events.find((event) => event.amount > 0) ?? null, bills: -events.reduce((sum, event) => event.amount < 0 && event.date <= day ? sum + event.amount : sum, 0), usual: usualDay(rows.filter(isDaily), now), salary: incomes.reduce((sum, rule) => sum + perMonth(rule), 0), events, until };
}

/** The most that can be spent every day without any day ending below zero. `first` is the number of the first day that spends: 1 for today, 0 when today is already done. */
function steady(money: number, events: Expected[], now: string, until: string, first: 0 | 1) {
  let left = money; let index = 0; let count = first; let best = { rate: Infinity, day: until };
  for (let date = now; date <= until; date = shiftDay(date, 1), count++) {
    while (index < events.length && events[index].date <= date) left += events[index++].amount;
    if (count) { const rate = left / count; if (rate < best.rate) best = { rate, day: date }; } else if (left < 0) best = { rate: left, day: date };
  }
  return Number.isFinite(best.rate) ? best : { rate: left, day: until };
}

/** How much of the money kept aside an expense would use up. `old` is the transaction it replaces. */
export function fromKept(book: Book, accountId: string, amount: number, kept: number, old?: Transaction) {
  if (!kept || book.accounts.find((item) => item.id === accountId)?.account_type === "credit") return 0; const before = spendable(book); const now = before + (old?.transaction_type === "expense" ? Number(old.amount) : 0) - amount;
  return now >= Math.min(kept, before) ? 0 : Math.min(amount, kept - now);
}

export type Verdict = { ok: boolean; /** Per day from tomorrow, before and after. */ before: number; after: number; short: { date: string; amount: number } | null; /** The first later day on which it fits. */ from: string | null; /** Days of salary. */ work: number | null };
/** What buying something today would do to the days after it. */
export function ifBought({ money, events, until, usual, salary }: Daily, price: number, now = today()): Verdict {
  let left = money - price; let index = 0; let short: Verdict["short"] = null; const days: number[] = [];
  for (let date = now, day = 0; date <= until; date = shiftDay(date, 1), day++) {
    while (index < events.length && events[index].date <= date) left += events[index++].amount;
    if (left < 0 && (!short || -left > short.amount)) short = { date, amount: -left };
    days.push(left - usual * day);
  }
  let from: string | null = null; if (short) for (let day = days.length - 1; day > 0 && days[day] >= 0; day--) from = shiftDay(now, day);
  return { ok: !short, before: steady(money, events, now, until, 0).rate, after: steady(money - price, events, now, until, 0).rate, short, from, work: salary > 0 ? price / (salary / 30) : null };
}

/** The entry that brings an account to what it really holds. Null when it already does. */
export function correction(book: Book, accountId: string, real: number, date = today()) {
  const account = book.accounts.find((item) => item.id === accountId); if (!account) return null;
  const gap = real - balances(book).byAccount.get(accountId)!; if (!gap) return null;
  // An account nothing was recorded for yet simply started with this much.
  if (!book.flows.get(accountId)?.count) return { opening: Number(account.opening_balance) + gap, gap };
  return { gap, row: { transaction_type: gap < 0 ? "expense" as const : "income" as const, amount: Math.abs(gap), occurred_on: date, account_id: accountId, to_account_id: null, category_id: null, note: gap < 0 ? "خرج‌های ثبت‌نشده" : "واریزهای ثبت‌نشده", tags: [CATCH_UP_TAG] } };
}
