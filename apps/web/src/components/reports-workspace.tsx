"use client";

import { useMemo, useState } from "react";
import { AskAiButton, type AiQuestion } from "@/components/ai-parts";
import { CategoryLink } from "@/components/category-link";
import { FlowChart } from "@/components/charts";
import { useCurrency } from "@/components/currency-provider";
import { Badge, Card, EmptyState, Loading, Money, PageHeader, Progress, TransactionRow } from "@/components/panel";
import { MonthReview } from "@/components/month-review";
import { describe } from "@/components/transactions-workspace";
import { AppButton, Segmented } from "@/components/ui-controls";
import { Icon } from "@/components/icons";
import { byId, loadBudgets, loaderFor, loadLatest, loadMonth, perCalendar, readBook, sumByCategory, swatch, totals, type Book, type Budget, type Transaction } from "@/lib/finance";
import { categoryIcon } from "@/lib/category-icon";
import { downloadCsv } from "@/lib/csv";
import { budgetStates } from "@/lib/insights";
import { loadInvestments, type Investment } from "@/lib/investments";
import { useQuery } from "@/lib/hooks";
import { dateParts, daysInMonth, monthEnd, monthKey, monthLabel, monthName, monthStart, shiftMonth, today } from "@/lib/dates";

const percent = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 1 });
const digits = new Intl.NumberFormat("fa-IR", { useGrouping: false });

const loadPage = perCalendar(async (calendar) => { const [book, budgets, investments] = await Promise.all([readBook(calendar), loadBudgets(), loadInvestments()]); return { book, budgets, investments }; });

export function ReportsWorkspace() {
  const { ready, calendar } = useCurrency(); const { data, error, reload } = useQuery(loadPage[calendar]);
  return data && ready ? <Reports key={calendar} {...data} /> : <><PageHeader title="گزارش‌ها" description="روند پولت را ماه‌به‌ماه ببین"><i className="bone" style={{ width: 208, height: 42 }} /><i className="bone" style={{ width: 112, height: 42 }} /></PageHeader><Loading shape="reports" error={error} retry={reload} /></>;
}

function change(value: number, before: number) {
  if (!before) return "ماه قبل داده‌ای نبود";
  const delta = (value - before) / before * 100;
  return Math.abs(delta) < 0.05 ? "بدون تغییر نسبت به ماه قبل" : `${percent.format(Math.abs(delta))}٪ ${delta > 0 ? "بیشتر" : "کمتر"} از ماه قبل`;
}

function Reports({ book, budgets, investments }: { book: Book; budgets: Budget[]; investments: Investment[] }) {
  const { calendar, formatDate } = useCurrency(); const thisMonth = monthKey(today(), calendar); const [selected, setSelected] = useState(thisMonth);
  const { months } = book; const [review, setReview] = useState(false);
  // Sums come with the book. The transactions themselves are only fetched for the month on screen.
  const { data: rows, error, reload } = useQuery(loadMonth(selected, calendar)); const flows = months.get(selected) ?? []; const sums = totals(flows); const before = totals(months.get(shiftMonth(selected, -1)) ?? []);
  // Twelve consecutive months ending now, or ending at the selection once it moves further back.
  const end = selected < shiftMonth(thisMonth, -11) ? selected : selected > thisMonth ? selected : thisMonth;
  const trend = Array.from({ length: 12 }, (_, index) => { const key = shiftMonth(end, index - 11); return { key, label: monthName(key, calendar), title: monthLabel(key, calendar), ...totals(months.get(key) ?? []) }; });
  const daily = Array.from({ length: daysInMonth(selected, calendar) }, (_, index) => ({ key: String(index + 1), label: index % 5 === 0 ? digits.format(index + 1) : "", title: `${digits.format(index + 1)} ${monthName(selected, calendar)}`, income: 0, expense: 0 }));
  for (const row of rows ?? []) if (row.transaction_type !== "transfer") daily[dateParts(row.occurred_on, calendar).d - 1][row.transaction_type] += Number(row.amount);
  const accounts = byId(book.accounts); const categories = byId(book.categories);
  const biggest = (rows ?? []).filter((row) => row.transaction_type === "expense").sort((a, b) => Number(b.amount) - Number(a.amount)).slice(0, 5);
  const tracked = budgetStates(book, budgets, selected);
  const invested = useMemo(() => { const sums = new Map<string, { buy: number; sell: number }>(); for (const item of investments) for (const row of item.investment_transactions) { const key = monthKey(row.occurred_on, calendar); const sum = sums.get(key) ?? { buy: 0, sell: 0 }; sum[row.transaction_type] += Number(row.amount_paid ?? 0); sums.set(key, sum); } return sums; }, [investments, calendar]);
  const activity = invested.get(selected) ?? { buy: 0, sell: 0 }; const everBought = [...invested.values()].reduce((sum, item) => sum + item.buy, 0);
  const ask = (id: string, name: string): AiQuestion => ({ task: "category", id, title: `بررسی «${name}»`, sends: "اسم این دسته و زیردسته‌هایش و جمع هر ماهشان در شش ماه اخیر." });
  const latest = [thisMonth, ...months.keys()].reduce((a, b) => a > b ? a : b);

  return <>
    <PageHeader title="گزارش‌ها" description="روند پولت را ماه‌به‌ماه ببین">
      <div className="stepper"><button type="button" className="icon-button" aria-label="ماه قبل" onClick={() => setSelected(shiftMonth(selected, -1))}><Icon name="previous" /></button><strong aria-live="polite">{monthLabel(selected, calendar)}</strong><button type="button" className="icon-button" aria-label="ماه بعد" disabled={selected >= latest} onClick={() => setSelected(shiftMonth(selected, 1))}><Icon name="next" /></button></div>
      {selected !== thisMonth && <AppButton variant="ghost" onClick={() => setSelected(thisMonth)}>ماه جاری</AppButton>}
      <AppButton variant="soft" icon="play" disabled={!flows.length} onClick={() => setReview(true)}>مرور ماه</AppButton>
      <AppButton variant="soft" icon="download" disabled={!rows?.length} onClick={() => downloadCsv(`finely-${selected}.csv`, rows!, book, formatDate)}>خروجی CSV</AppButton>
    </PageHeader>
    <div className="stats">
      <Card><Badge small icon="wallet" color="var(--accent)" /><span>خالص ماه</span><strong className={sums.net < 0 ? "is-negative" : ""}><Money amount={sums.net} compact /></strong><small>درآمد منهای هزینه</small></Card>
      <Card><Badge small icon="down" color="var(--positive)" /><span>درآمد</span><strong><Money amount={sums.income} compact /></strong><small>{change(sums.income, before.income)}</small></Card>
      <Card><Badge small icon="up" color="var(--expense)" /><span>هزینه</span><strong><Money amount={sums.expense} compact /></strong><small>{change(sums.expense, before.expense)}</small></Card>
      <Card><Badge small icon="coins" color="#f2a600" /><span>نرخ پس‌انداز</span><strong>{sums.income ? `${percent.format(sums.net / sums.income * 100)}٪` : "—"}</strong><small>از درآمد همین ماه</small></Card>
    </div>
    <Card title="روند ۱۲ ماه" aside={<small>برای دیدن هر ماه، روی ستونش بزن</small>}><FlowChart points={trend} selected={selected} onSelect={setSelected} caption="درآمد و هزینهٔ ۱۲ ماه" /></Card>
    {!flows.length ? <Card><EmptyState icon="chart" title={`در ${monthLabel(selected, calendar)} چیزی ثبت نشده`} /></Card> : <>
      <div className="columns"><Breakdown title="هزینه به تفکیک دسته" type="expense" from={monthStart(selected, calendar)} to={monthEnd(selected, calendar)} items={sumByCategory(flows, "expense", book.categories)} empty="این ماه هزینه‌ای ثبت نشده." ask={ask} /><Breakdown title="منابع درآمد" type="income" from={monthStart(selected, calendar)} to={monthEnd(selected, calendar)} items={sumByCategory(flows, "income", book.categories)} empty="این ماه درآمدی ثبت نشده." /></div>
      {!rows ? <Loading shape="chart" error={error} retry={reload} /> : <Card title="جریان روزانه"><FlowChart points={daily} caption={`درآمد و هزینهٔ روزهای ${monthLabel(selected, calendar)}`} /></Card>}
      {biggest.length > 0 && <Card title="بزرگ‌ترین هزینه‌ها" className="card--list">{biggest.map((row) => { const text = describe(row, accounts, categories); return <TransactionRow key={row.id} row={row} {...text} detail={`${text.detail} · ${formatDate(row.occurred_on)}`} />; })}</Card>}
    </>}
    {tracked.length > 0 && <Card title={`بودجه در ${monthLabel(selected, calendar)}`}><div className="meters">{tracked.map((item) => <div key={item.id}><span><strong><Badge small icon={categoryIcon(item.category)} color={swatch(item.category?.color)} />{item.category?.name ?? "دستهٔ حذف‌شده"}</strong><small className={item.share > 100 ? "is-negative" : ""}><Money amount={item.spent} compact /> از <Money amount={item.limit} compact /> · {percent.format(item.share)}٪</small></span><Progress value={item.share} color={swatch(item.category?.color)} over={item.share > 100} /></div>)}</div></Card>}
    <TagReport book={book} month={rows ?? []} />
    {everBought > 0 && <Card title="سرمایه‌گذاری"><dl className="facts"><div><dt>خرید این ماه</dt><dd><Money amount={activity.buy} compact /></dd></div><div><dt>فروش این ماه</dt><dd><Money amount={activity.sell} compact /></dd></div><div><dt>کل خریدها تا امروز</dt><dd><Money amount={everBought} compact /></dd></div></dl></Card>}
    <YearTable months={months} invested={invested} />
    {review && <MonthReview book={book} month={selected} onClose={() => setReview(false)} />}
  </>;
}

/** What each tag added up to. Opening one lists its transactions. */
function TagReport({ book, month }: { book: Book; month: Transaction[] }) {
  const { formatDate } = useCurrency(); const [scope, setScope] = useState<"month" | "all">("month"); const [open, setOpen] = useState<string | null>(null);
  const accounts = byId(book.accounts); const categories = byId(book.categories);
  if (!book.tags.length) return null;
  const groups = new Map<string, Transaction[]>(); for (const row of month) for (const tag of row.tags) groups.set(tag, [...groups.get(tag) ?? [], row]);
  const tags = (scope === "all" ? book.tags.map((item) => ({ ...item, rows: null })) : [...groups].map(([tag, rows]) => ({ tag, rows, count: rows.length, ...totals(rows) }))).sort((a, b) => b.expense + b.income - a.expense - a.income);
  const list = (rows: Transaction[]) => <div className="row-group">{rows.map((row) => { const text = describe(row, accounts, categories); return <TransactionRow key={row.id} row={row} {...text} detail={`${text.detail} · ${formatDate(row.occurred_on)}`} />; })}</div>;
  return <Card title="برچسب‌ها" className="card--list" aside={<Segmented label="بازه" value={scope} onChange={setScope} options={[["month", "این ماه"], ["all", "همه"]]} />}>
    {!tags.length && <p className="hint">این ماه تراکنش برچسب‌داری نیست.</p>}
    {tags.map((item) => <div key={item.tag}><button type="button" className="row row--button" aria-expanded={open === item.tag} onClick={() => setOpen(open === item.tag ? null : item.tag)}><Badge icon="tag" color="var(--accent)" /><span className="row__text"><strong>{item.tag}</strong><small>{digits.format(item.count)} تراکنش</small></span><span className="row__end">{item.expense > 0 && <b><Money amount={item.expense} sign="−" compact /></b>}{item.income > 0 && <b className="is-positive"><Money amount={item.income} sign="+" compact /></b>}</span></button>
      {open === item.tag && (item.rows ? list(item.rows.slice(0, 50)) : <TagRows tag={item.tag} show={list} />)}</div>)}
  </Card>;
}

/** The latest fifty with a tag, whatever month they are from. */
function TagRows({ tag, show }: { tag: string; show: (rows: Transaction[]) => React.ReactNode }) {
  const { data, error, reload } = useQuery(loaderFor(`tag/${tag}`, () => loadLatest(50, { tag })));
  return data ? show(data) : <Loading error={error} retry={reload} />;
}

function YearTable({ months, invested }: { months: Book["months"]; invested: Map<string, { buy: number }> }) {
  const { calendar, format, label } = useCurrency(); const now = Number(monthKey(today(), calendar).split("-")[0]); const [year, setYear] = useState(now);
  const years = [...months.keys(), ...invested.keys()].map((key) => Number(key.split("-")[0])); const first = Math.min(now, ...years); const last = Math.max(now, ...years);
  const rows = Array.from({ length: 12 }, (_, index) => { const key = `${year}-${String(index + 1).padStart(2, "0")}`; return { key, ...totals(months.get(key) ?? []), bought: invested.get(key)?.buy ?? 0 }; });
  const sum = rows.reduce((all, row) => ({ income: all.income + row.income, expense: all.expense + row.expense, net: all.net + row.net, bought: all.bought + row.bought }), { income: 0, expense: 0, net: 0, bought: 0 });
  const cells = (row: typeof sum) => <><td className="amount">{format(row.income)}</td><td className="amount">{format(row.expense)}</td><td className={row.net < 0 ? "is-negative" : ""}><bdi dir="ltr" className="amount">{row.net < 0 ? "−" : ""}{format(Math.abs(row.net))}</bdi></td><td>{row.income ? <bdi dir="ltr">{percent.format(row.net / row.income * 100)}٪</bdi> : "—"}</td><td className="amount">{format(row.bought)}</td></>;
  return <Card title={`جدول سال ${digits.format(year)}`} aside={<div className="stepper"><button type="button" className="icon-button" aria-label="سال قبل" disabled={year <= first} onClick={() => setYear(year - 1)}><Icon name="previous" /></button><button type="button" className="icon-button" aria-label="سال بعد" disabled={year >= last} onClick={() => setYear(year + 1)}><Icon name="next" /></button></div>}>
    <div className="table-scroll" tabIndex={0} role="region" aria-label={`جدول سال ${digits.format(year)}`}><table className="table"><caption>همهٔ مبلغ‌ها به {label}</caption><thead><tr><th>ماه</th><th>درآمد</th><th>هزینه</th><th>خالص</th><th>نرخ پس‌انداز</th><th>سرمایه‌گذاری</th></tr></thead>
      <tbody>{rows.map((row) => <tr key={row.key} className={row.income || row.expense || row.bought ? "" : "is-empty"}><th scope="row">{monthName(row.key, calendar)}</th>{cells(row)}</tr>)}</tbody><tfoot><tr><th scope="row">جمع</th>{cells(sum)}</tr></tfoot></table></div>
  </Card>;
}

type Sums = ReturnType<typeof sumByCategory>;
/** Every name leads to the transactions behind its sum. */
function Breakdown({ title, items, empty, ask, ...range }: { ask?: (id: string, name: string) => AiQuestion; title: string; items: Sums; empty: string; type: "income" | "expense"; from: string; to: string }) {
  return <Card title={title}>{items.length ? <div className="meters">{items.map((item) => <div key={item.id}><span><CategoryLink filters={{ ...range, category: item.id }}><strong><Badge small icon={item.icon} color={item.color} />{item.name}</strong></CategoryLink><small><Money amount={item.amount} compact /> · {percent.format(item.share)}٪{ask && item.id && <AskAiButton variant="ghost" label="بررسی" question={ask(item.id, item.name)} />}</small></span><Progress value={item.share} color={item.color} />{item.parts.length > 0 && <Parts of={item} range={range} />}</div>)}</div> : <p className="hint">{empty}</p>}</Card>;
}
/** The subcategories, each with its share of the main one. */
function Parts({ of: { id, amount, color, parts }, range }: { of: Sums[number]; range: { type: "income" | "expense"; from: string; to: string } }) {
  const [all, setAll] = useState(false); const shown = all || parts.length < 5 ? parts : parts.slice(0, 3);
  return <ul className="parts">{shown.map((part) => <li key={part.id}><span><CategoryLink filters={{ ...range, category: part.id === id ? "" : part.id }}>{part.name}</CategoryLink><small><Money amount={part.amount} compact /> · {percent.format(part.amount / amount * 100)}٪</small></span><Progress value={part.amount / amount * 100} color={color} /></li>)}
    {shown.length < parts.length && <li><button type="button" className="text-link" onClick={() => setAll(true)}>{digits.format(parts.length - shown.length)} زیردستهٔ دیگر</button></li>}</ul>;
}
