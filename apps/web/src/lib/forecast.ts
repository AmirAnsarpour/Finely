import { titleOf, type Cheque } from "@/lib/cheques";
import { shiftDay, today } from "@/lib/dates";
import type { Transaction } from "@/lib/finance";
import { openDues, type Person } from "@/lib/people";
import { dueDate, type Installment } from "@/lib/plans";
import { nextAfter, type Recurring } from "@/lib/recurring";

export type Plans = { rules: Recurring[]; installments: Installment[]; people: Person[]; cheques: Cheque[] };
export type Expected = { key: string; date: string; title: string; amount: number; late: boolean; href: string; /** Salary and the like, from a rule of the user. */ income?: boolean };
/** Everything already known to come in or go out up to a day. What is overdue is expected today. */
export function expected({ rules, installments, people, cheques }: Plans, until: string, now = today()): Expected[] {
  const events: Expected[] = []; const add = (key: string, date: string, title: string, amount: number, href: string) => { if (date <= until) events.push({ key, date: date < now ? now : date, title, amount, late: date < now, href, income: amount > 0 && href === "/app/recurring" }); };
  for (const rule of rules) if (!rule.paused && rule.transaction_type !== "transfer") for (let date = rule.next_on; date <= until && (!rule.end_on || date <= rule.end_on); date = nextAfter(rule, date)) add(`${rule.id}/${date}`, date, rule.note || (rule.transaction_type === "income" ? "درآمد تکرارشونده" : "هزینهٔ تکرارشونده"), rule.transaction_type === "income" ? Number(rule.amount) : -Number(rule.amount), "/app/recurring");
  for (const item of installments) {
    const paid = new Set(item.installment_payments.filter((row) => row.paid_on).map((row) => row.installment_number));
    for (let number = 1; number <= item.total_installments; number++) { if (paid.has(number)) continue; const due = dueDate(item, number); if (due > until) break; add(`${item.id}/${number}`, due, `قسط ${item.name}`, -Number(item.monthly_amount), "/app/installments"); }
  }
  for (const person of people) openDues(person).forEach((due, index) => add(`${person.id}/${index}`, due.due, due.amount > 0 ? `طلب از ${person.name}` : `بدهی به ${person.name}`, due.amount, "/app/people"));
  // A cheque of the user that bounced still has to be paid. One they were given and that bounced may never come.
  for (const cheque of cheques) if (cheque.status === "open" || (cheque.status === "bounced" && cheque.direction === "paid")) add(cheque.id, cheque.due_on, titleOf(cheque), cheque.direction === "paid" ? -Number(cheque.amount) : Number(cheque.amount), "/app/cheques");
  return events.sort((a, b) => a.date.localeCompare(b.date) || a.amount - b.amount);
}

/** The balance on each day from today on, and its lowest point. */
export function runway(balance: number, events: Expected[], until: string, now = today()) {
  const days: { date: string; balance: number }[] = []; let current = balance; let index = 0;
  for (let date = now; date <= until; date = shiftDay(date, 1)) { while (index < events.length && events[index].date <= date) current += events[index++].amount; days.push({ date, balance: current }); }
  return { days, end: current, low: days.reduce((a, b) => b.balance < a.balance ? b : a) };
}

/** What an ordinary day costs: the median of the last thirty days, so one rent or one big purchase does not count as daily life. */
export function usualDay(rows: Transaction[], now = today()) {
  const from = shiftDay(now, -30); const sums = new Map<string, number>();
  for (const row of rows) if (row.transaction_type === "expense" && row.occurred_on >= from && row.occurred_on < now) sums.set(row.occurred_on, (sums.get(row.occurred_on) ?? 0) + Number(row.amount));
  const days = [...sums.values(), ...Array<number>(30 - sums.size).fill(0)].sort((a, b) => a - b); return (days[14] + days[15]) / 2;
}
