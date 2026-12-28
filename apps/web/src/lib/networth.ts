import { addJalaliMonths, monthEnd, monthKey, shiftMonth, today } from "@/lib/dates";
import { balances, type Book } from "@/lib/finance";
import { portfolioValue, type Investment, type Prices } from "@/lib/investments";
import { netOfAll, type Person } from "@/lib/people";
import { savedOf, type Goal, type Installment } from "@/lib/plans";

export type Holdings = { goals: Goal[]; installments: Installment[]; investments: Investment[]; people: Person[] };
/** What is owned and owed at the end of a day. A loan counts from one month before its first instalment. */
function partsAt({ goals, installments, investments, people }: Holdings, prices: Prices, day: string) {
  return {
    invested: portfolioValue(investments.map((item) => ({ ...item, investment_transactions: item.investment_transactions.filter((row) => row.occurred_on <= day) })), prices),
    saved: goals.reduce((sum, goal) => sum + savedOf({ ...goal, goal_contributions: goal.goal_contributions.filter((row) => row.occurred_on <= day) }), 0),
    debt: installments.reduce((sum, item) => addJalaliMonths(item.start_on, -1) > day ? sum : sum + Math.max(0, item.total_installments - item.installment_payments.filter((row) => row.paid_on && row.paid_on <= day).length) * Number(item.monthly_amount), 0),
    owed: netOfAll(people, day),
  };
}
export const netWorth = (book: Book, holdings: Holdings, prices: Prices) => { const cash = balances(book).total; const parts = partsAt(holdings, prices, "9999-12-31"); return { cash, ...parts, total: cash + parts.invested + parts.saved + parts.owed - parts.debt }; };

/**
 * Month ends, the last one being now. Cash is walked back from today's balance by what each month moved; investments are
 * what was held then at today's prices, because old prices are not kept.
 */
export function netWorthHistory(book: Book, holdings: Holdings, prices: Prices, count = 12) {
  const { calendar } = book; const now = monthKey(today(), calendar); const current = netWorth(book, holdings, prices);
  // Money that never moved was there before the first record, so the line starts with the first month that has any.
  const dates = [...holdings.goals.flatMap((goal) => goal.goal_contributions), ...holdings.investments.flatMap((item) => item.investment_transactions), ...holdings.people.flatMap((person) => person.person_entries)].map((row) => row.occurred_on);
  const first = [...book.months.keys(), ...dates.map((date) => monthKey(date, calendar))].reduce((a, b) => a < b ? a : b, now); const points = [{ key: now, total: current.total }];
  let cash = current.cash; for (const [month, delta] of book.cash) if (month > now) cash -= delta;
  for (let index = 1; index < count; index++) {
    const key = shiftMonth(now, -index); if (key < first) break; cash -= book.cash.get(shiftMonth(key, 1)) ?? 0;
    const parts = partsAt(holdings, prices, monthEnd(key, calendar)); points.unshift({ key, total: cash + parts.invested + parts.saved + parts.owed - parts.debt });
  }
  return points;
}
