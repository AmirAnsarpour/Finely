import { titleOf, type Cheque } from "@/lib/cheques";
import { openDues, type Person } from "@/lib/people";
import { daysUntil, dueState, progress, type Installment } from "@/lib/plans";
import type { Recurring } from "@/lib/recurring";

export type Message = { title: string; body: string; url: string };
export type Waiting = Pick<Recurring, "note" | "amount">;
/** What one person is reminded of on a day: everything overdue or due within `days`, and recurring transactions that wait for a yes. Null when there is nothing. */
export function reminderFor({ installments, people, cheques, waiting }: { installments: Installment[]; people: Person[]; cheques: Cheque[]; waiting: Waiting[] }, days: number, today: string, price: (amount: number) => string): Message | null {
  const dues = [
    ...installments.flatMap((item) => { const { next } = progress(item); return next ? [{ due: next.due, url: "/app/installments", text: `قسط «${item.name}»: ${dueState(next.due, today).text} · ${price(Number(item.monthly_amount))}` }] : []; }),
    ...people.flatMap(openDues).map(({ person, due, amount }) => ({ due, url: "/app/people", text: `${amount > 0 ? "طلب از" : "بدهی به"} «${person.name}»: ${dueState(due, today).text} · ${price(Math.abs(amount))}` })),
    ...cheques.filter((item) => item.status === "open").map((item) => ({ due: item.due_on, url: "/app/cheques", text: `${titleOf(item)}: ${dueState(item.due_on, today).text} · ${price(Number(item.amount))}` })),
  ].filter((item) => daysUntil(item.due, today) <= days).sort((a, b) => a.due.localeCompare(b.due));
  const asks = waiting.map((rule) => `${rule.note || "تراکنش تکرارشونده"}: منتظر تأیید تو · ${price(Number(rule.amount))}`); const lines = [...dues.map((item) => item.text), ...asks]; if (!lines.length) return null;
  // Push services refuse messages over about 4 kB, and no phone shows more lines than this.
  return { title: dues.length ? "سررسیدهای نزدیک" : "تراکنش منتظر تأیید", body: [...lines.slice(0, 5), ...(lines.length > 5 ? [`و ${new Intl.NumberFormat("fa-IR").format(lines.length - 5)} مورد دیگر`] : [])].map((line) => line.slice(0, 160)).join("\n"), url: dues[0]?.url ?? "/app/recurring" };
}
