"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useCurrency } from "@/components/currency-provider";
import { Badge, Dialog, Loading, Money } from "@/components/panel";
import { AppButton } from "@/components/ui-controls";
import { byId, loadBudgets, loadMonth, NO_CATEGORY, sumByCategory, totals, type Book, type Transaction } from "@/lib/finance";
import { useQuery } from "@/lib/hooks";
import { budgetStates } from "@/lib/insights";
import { dateParts, daysInMonth, monthKey, monthLabel, monthName, shiftMonth, today } from "@/lib/dates";

const number = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 0 });
type Slide = { key: string; line: string; big: ReactNode; more?: ReactNode };

/** The story of one month, one thing at a time. */
export function MonthReview({ book, month, onClose }: { book: Book; month: string; onClose: () => void }) {
  const { calendar } = useCurrency(); const { data: rows, error, reload } = useQuery(loadMonth(month, calendar)); const { data: budgets } = useQuery(loadBudgets);
  return <Dialog title={`مرور ${monthLabel(month, calendar)}`} className="dialog--story" onClose={onClose}>
    {rows && budgets ? <Story key={month} slides={slidesOf(book, month, rows, budgetStates(book, budgets.filter((item) => monthKey(item.starts_on, calendar) <= month), month))} onClose={onClose} /> : <Loading error={error} retry={reload} />}
  </Dialog>;
}

function slidesOf(book: Book, month: string, rows: Transaction[], budgets: ReturnType<typeof budgetStates>): Slide[] {
  const { calendar, months, categories } = book; const flows = months.get(month) ?? []; const sums = totals(flows); const before = totals(months.get(shiftMonth(month, -1)) ?? []);
  const running = monthKey(today(), calendar) === month; const length = running ? dateParts(today(), calendar).d : daysInMonth(month, calendar); const slides: Slide[] = []; const name = monthName(month, calendar);
  // Half a month against a whole one would always look like good news.
  const change = !running && before.expense ? (sums.expense - before.expense) / before.expense * 100 : null;
  slides.push({ key: "total", line: running ? `${name} تا امروز خرج کردی` : `${name} خرج کردی`, big: <Money amount={sums.expense} compact />, more: change === null ? `در ${number.format(flows.reduce((sum, item) => sum + item.count, 0))} تراکنش` : Math.abs(change) < 1 ? `تقریباً مثل ${monthName(shiftMonth(month, -1), calendar)}` : <>{number.format(Math.min(999, Math.abs(change)))}٪ {change > 0 ? "بیشتر" : "کمتر"} از {monthName(shiftMonth(month, -1), calendar)}</> });
  const top = sumByCategory(flows, "expense", categories);
  if (top.length) slides.push({ key: "category", line: "بیشترین خرجت برای این بود", big: top[0].name, more: <ul>{top.slice(0, 3).map((item) => <li key={item.id}><Badge small icon={item.icon} color={item.color} /><span>{item.name}</span><b><Money amount={item.amount} compact /></b><small>{number.format(item.share)}٪</small></li>)}</ul> });
  const expenses = rows.filter((row) => row.transaction_type === "expense"); const biggest = expenses.reduce<Transaction | null>((a, b) => a && Number(a.amount) >= Number(b.amount) ? a : b, null); const names = byId(categories); const day = (date: string) => `${number.format(dateParts(date, calendar).d)} ${name}`;
  if (biggest && expenses.length > 1) slides.push({ key: "biggest", line: "بزرگ‌ترین خرج", big: <Money amount={biggest.amount} compact />, more: `${biggest.note || names.get(biggest.category_id ?? "")?.name || NO_CATEGORY} · ${day(biggest.occurred_on)}` });
  const daily = new Map<string, number>(); for (const row of expenses) daily.set(row.occurred_on, (daily.get(row.occurred_on) ?? 0) + Number(row.amount));
  const quiet = length - [...daily.keys()].filter((date) => dateParts(date, calendar).d <= length).length;
  if (daily.size > 1) { const [date, amount] = [...daily].reduce((a, b) => b[1] > a[1] ? b : a); slides.push({ key: "days", line: "پرخرج‌ترین روز", big: day(date), more: <><Money amount={amount} compact />{quiet > 0 && <> · {number.format(quiet)} روز هم اصلاً خرج نکردی</>}</> }); }
  if (sums.income) slides.push({ key: "saved", line: sums.net >= 0 ? "از درآمدت نگه داشتی" : "بیشتر از درآمدت خرج کردی", big: <Money amount={Math.abs(sums.net)} compact />, more: sums.net >= 0 ? `${number.format(sums.net / sums.income * 100)}٪ از درآمد ${name}` : <>درآمد <Money amount={sums.income} compact /></> });
  const kept = budgets.filter((item) => item.share <= 100).length;
  if (budgets.length) slides.push({ key: "budgets", line: "بودجه‌ها", big: `${number.format(kept)} از ${number.format(budgets.length)}`, more: kept === budgets.length ? "هیچ بودجه‌ای از سقف رد نشد" : `از سقف رد شد: ${budgets.filter((item) => item.share > 100).map((item) => item.category?.name ?? NO_CATEGORY).join("، ")}` });
  return slides;
}

function Story({ slides, onClose }: { slides: Slide[]; onClose: () => void }) {
  const [at, setAt] = useState(0); const slide = slides[at]; const last = at === slides.length - 1; const next = () => last ? onClose() : setAt(at + 1); const back = () => setAt(Math.max(0, at - 1));
  // The page runs right to left, so the left arrow goes on.
  // Listens on the window: the focus may be on the close button, outside this part.
  useEffect(() => { const press = (event: KeyboardEvent) => { if (event.key === "ArrowLeft") next(); else if (event.key === "ArrowRight") back(); }; window.addEventListener("keydown", press); return () => window.removeEventListener("keydown", press); });
  return <div className="story">
    <div className="story__steps" role="img" aria-label={`${number.format(at + 1)} از ${number.format(slides.length)}`}>{slides.map((item, index) => <i key={item.key} className={index <= at ? "is-done" : ""} />)}</div>
    <div className="story__slide" key={slide.key} aria-live="polite"><p>{slide.line}</p><strong>{slide.big}</strong>{slide.more && <div>{slide.more}</div>}</div>
    <footer><AppButton type="button" variant="ghost" disabled={!at} onClick={back}>قبلی</AppButton><AppButton type="button" data-autofocus autoFocus onClick={next}>{last ? "تمام" : "بعدی"}</AppButton></footer>
  </div>;
}
