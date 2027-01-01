"use client";

import Link from "next/link";
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { Wallet } from "@/components/account-card";
import { SpendChart, SpendDonut } from "@/components/charts";
import { useCurrency } from "@/components/currency-provider";
import { Icon } from "@/components/icons";
import { forecastText } from "@/components/budgets-workspace";
import { Badge, Card, CountUp, EmptyState, Insights, Loading, Money, PageHeader, Progress, TransactionRow, type Insight } from "@/components/panel";
import { DailyHero } from "@/components/daily-card";
import { MonthReview } from "@/components/month-review";
import { ForecastCard, GoalsCard, LayoutDialog, NetWorthCard, PeopleCard } from "@/components/overview-cards";
import { OpenTransaction } from "@/components/open-transaction";
import { PendingCard } from "@/components/recurring-workspace";
import { TransactionDialog } from "@/components/transaction-dialog";
import { describe } from "@/components/transactions-workspace";
import { AppButton } from "@/components/ui-controls";
import { active, balances, byId, currentUserId, loadBudgets, loadRecent, loadTransactions, perCalendar, readBook, sumByCategory, swatch, totals, NO_CATEGORY, type Transaction } from "@/lib/finance";
import { categoryIcon } from "@/lib/category-icon";
import { daily } from "@/lib/daily";
import { budgetStates } from "@/lib/insights";
import { loadInvestments, loadPrices } from "@/lib/investments";
import { netWorth } from "@/lib/networth";
import { loadPeople } from "@/lib/people";
import { dueState, loadGoals, loadInstallments, progress } from "@/lib/plans";
import { loadCheques, titleOf } from "@/lib/cheques";
import { loadInbox } from "@/lib/inbox";
import { InboxCard } from "@/components/inbox-card";
import { DEFAULT_LAYOUT, loadLayout, type CardId } from "@/lib/dashboard";
import { loadRecurring } from "@/lib/recurring";
import { loadReserve } from "@/lib/settings";
import { fromStart } from "@/lib/start";
import { createClient } from "@/lib/supabase/client";
import { usePhone, useQuery } from "@/lib/hooks";
import { dateParts, daysInMonth, monthKey, monthLabel, monthName, monthStart, shiftMonth, today } from "@/lib/dates";

// The name only decorates the greeting, so a failed read must not block the page.
const loadName = () => fromStart((shared) => shared.name, async () => (await createClient().from("profiles").select("display_name").eq("id", await currentUserId()).maybeSingle()).data?.display_name as string | null);
const loadPlans = async () => { const [goals, installments, investments, rules, people, cheques, inbox] = await Promise.all([loadGoals(), loadInstallments(), loadInvestments(), loadRecurring(), loadPeople(), loadCheques(), loadInbox()]); return { goals, installments, investments, rules, people, cheques: cheques ?? [], inbox }; };
const percent = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 0 });
/** The transactions of this month and the last one: the daily lines need them, everything older comes as sums. */
const loadOverview = perCalendar(async (calendar) => {
  const [book, budgets, rows, latest, layout, name, plans, reserve] = await Promise.all([readBook(calendar), loadBudgets(), loadTransactions({ from: monthStart(shiftMonth(monthKey(today(), calendar), -1), calendar) }), loadRecent(), loadLayout(), loadName().catch(() => undefined), loadPlans(), loadReserve().catch(() => ({ amount: 0, until: null }))]);
  return { book, budgets, rows, latest, layout, name, plans, reserve };
});
type Data = Awaited<ReturnType<(typeof loadOverview)["jalali"]>>;
function greeting() { const hour = new Date().getHours(); return hour < 5 ? "شب بخیر" : hour < 12 ? "صبح بخیر" : hour < 17 ? "ظهر بخیر" : hour < 20 ? "عصر بخیر" : "شب بخیر"; }

export function FinanceOverview() {
  const { ready, calendar } = useCurrency(); const { data, error, reload } = useQuery(loadOverview[calendar]); const [adding, setAdding] = useState(false); const [arranging, setArranging] = useState(false); const [arranged, setArranged] = useState<Data["layout"] | null>(null);
  const layout = arranged ?? data?.layout;
  return <>
    <PageHeader title={data && ready ? [greeting(), data.name].filter(Boolean).join("، ") : "عصر بخیر، دوست من"} pending={!data || !ready} description="وضعیت پولت در یک نگاه"><AppButton variant="ghost" icon="layout" disabled={!data || !ready} onClick={() => setArranging(true)}>چیدمان</AppButton><AppButton icon="plus" className="in-tabbar" disabled={!data || !ready} onClick={() => setAdding(true)}>ثبت تراکنش</AppButton></PageHeader>
    {data && ready ? <Overview {...data} layout={layout!} onAdd={() => setAdding(true)} onSaved={reload} /> : <Loading shape="overview" error={error} retry={reload} />}
    {data && adding && <TransactionDialog book={data.book} onClose={() => setAdding(false)} onSaved={reload} />}
    {arranging && layout && <LayoutDialog layout={layout} onChange={setArranged} onClose={() => setArranging(false)} />}
  </>;
}

function Overview({ book, budgets, rows, latest, layout, plans, reserve, onAdd, onSaved }: Data & { onAdd: () => void; onSaved: () => void }) {
  const { calendar } = useCurrency(); const now = today(); const month = monthKey(now, calendar); const before = shiftMonth(month, -1);
  const { byAccount, total } = useMemo(() => balances(book), [book]);
  const inMonth = (key: string) => rows.filter((row) => monthKey(row.occurred_on, calendar) === key);
  const current = inMonth(month); const previous = inMonth(before);
  const sums = totals(current); const days = Math.max(daysInMonth(month, calendar), daysInMonth(before, calendar));
  const running = (rows: Transaction[], length: number) => { const daily = Array<number>(length).fill(0); for (const row of rows) if (row.transaction_type === "expense") { const day = dateParts(row.occurred_on, calendar).d; if (day <= length) daily[day - 1] += Number(row.amount); } let sum = 0; return daily.map((value) => sum += value); };
  const accounts = byId(book.accounts); const categories = byId(book.categories);
  const breakdown = sumByCategory(current, "expense", book.categories);
  const { data: prices } = useQuery(loadPrices); const [review, setReview] = useState(false); const [opened, setOpened] = useState<Transaction | null>(null);
  const holdings = { ...plans, people: plans.people ?? [] };
  // Compared with the same stretch of last month: a whole month against half a month would always look like good news.
  const untilToday = previous.filter((row) => dateParts(row.occurred_on, calendar).d <= dateParts(now, calendar).d); const soFar = totals(untilToday);
  const states = budgetStates(book, budgets, month); const insights: Insight[] = [];
  const over = states.filter((item) => item.share > 100); const near = states.filter((item) => item.share >= 80 && item.share <= 100); const heading = states.find((item) => item.share < 80 && item.forecast?.overOn);
  const nameOf = (item: (typeof states)[number]) => item.category?.name ?? NO_CATEGORY;
  if (over.length) insights.push({ icon: "budget", tone: "bad", text: <>{over.length === 1 ? <>«{nameOf(over[0])}» <Money amount={over[0].spent - over[0].limit} compact /> از سقف رد شده.</> : `${percent.format(over.length)} بودجه از سقف رد شده: ${over.map(nameOf).join("، ")}.`}</> });
  if (near.length) insights.push({ icon: "budget", tone: "warn", text: `${near.map((item) => `«${nameOf(item)}»`).join("، ")} به سقف نزدیک است.` });
  if (heading) insights.push({ icon: "trend", tone: "warn", text: `«${nameOf(heading)}» ${forecastText(heading)}.` });
  const dues = (plans?.installments ?? []).flatMap((item) => { const { next } = progress(item); const due = next && dueState(next.due); return due && due.state !== "later" ? [{ item, due }] : []; }).sort((a, b) => a.due.days - b.due.days);
  for (const { item, due } of dues.slice(0, 2)) insights.push({ icon: "calendar", tone: due.state === "late" ? "bad" : "warn", text: <>قسط «{item.name}»: {due.text} · <Money amount={item.monthly_amount} compact /></> });
  for (const cheque of plans.cheques.filter((item) => item.status === "open" && dueState(item.due_on).state !== "later").slice(0, 2)) { const due = dueState(cheque.due_on); insights.push({ icon: "cheque", tone: due.state === "late" ? "bad" : "warn", text: <>{titleOf(cheque)}: {due.text} · <Money amount={cheque.amount} compact /></> }); }
  const earlier = new Map(sumByCategory(untilToday, "expense", book.categories).map((item) => [item.id, item.amount]));
  const rise = breakdown.map((item) => ({ ...item, extra: item.amount - (earlier.get(item.id) ?? 0), ratio: earlier.get(item.id) ? item.amount / earlier.get(item.id)! - 1 : 0 })).filter((item) => item.ratio > .1).sort((a, b) => b.extra - a.extra)[0];
  if (rise) insights.push({ icon: "up", tone: "info", text: <>خرج «{rise.name}» {percent.format(rise.ratio * 100)}٪ بیشتر از همین روزهای ماه قبل است (<Money amount={rise.extra} compact sign="+" />).</> });
  if (breakdown.length > 1 && breakdown[0].share >= 30) insights.push({ icon: breakdown[0].icon, tone: "info", text: `${percent.format(breakdown[0].share)}٪ خرج این ماه برای «${breakdown[0].name}» بوده.` });
  const tracked = states.slice(0, 4);

  const cards: Record<CardId, ReactNode> = {
    pending: <><InboxCard book={book} items={plans.inbox} /><PendingCard book={book} rules={plans?.rules ?? []} /></>,
    // The first days of a month are when the last one is worth a look.
    review: dateParts(now, calendar).d <= 7 && previous.length > 0 && <section className="card review-card"><div><h2>مرور {monthName(before, calendar)} آماده است</h2><p>بیشترین خرج، پس‌انداز و مقایسه با ماه قبلش</p></div><AppButton icon="play" onClick={() => setReview(true)}>ببین</AppButton></section>,
    insights: insights.length > 0 && <Card title="به چشم می‌آید"><Insights items={insights} /></Card>,
    forecast: holdings && <ForecastCard book={book} kept={reserve.amount} rules={plans.rules ?? []} cheques={plans.cheques} holdings={holdings} rows={rows} />,
    networth: holdings && prices && <NetWorthCard book={book} holdings={holdings} prices={prices} />,
    trend: <Card title="روند هزینه">{sums.expense || totals(previous).expense ? <SpendChart current={running(current, dateParts(now, calendar).d)} previous={running(previous, daysInMonth(before, calendar))} days={days} /> : <p className="hint">با ثبت اولین هزینه، روند این ماه را در کنار ماه قبل می‌بینی.</p>}</Card>,
    recent: <Card title="تراکنش‌های اخیر" aside={<Link href="/app/transactions">همه</Link>} className="card--list">
        {latest.length ? latest.map((row) => <RecentRow key={row.id} row={row} text={describe(row, accounts, categories)} onOpen={() => setOpened(row)} />) : <EmptyState icon="list" title="هنوز چیزی ثبت نشده"><p>با اولین تراکنش، تصویر مالی‌ات اینجا شکل می‌گیرد.</p><AppButton icon="plus" onClick={onAdd}>ثبت اولین تراکنش</AppButton></EmptyState>}
      </Card>,
    spend: breakdown.length > 0 && <Card title="خرج این ماه" aside={<Link href="/app/reports">گزارش</Link>}><SpendDonut items={breakdown} from={monthStart(month, calendar)} /></Card>,
    accounts: <Card title="حساب‌ها" aside={<Link href="/app/accounts">مدیریت</Link>}>
        {active(book.accounts).length > 0 && <Wallet accounts={active(book.accounts)} balance={(id) => byAccount.get(id) ?? 0} />}
        {!active(book.accounts).length && <p className="hint">هنوز حسابی نساخته‌ای.</p>}
      </Card>,
    budget: <Card title="بودجهٔ این ماه" aside={<Link href="/app/budgets">همه</Link>}>
        {tracked.length ? <div className="meters">{tracked.map((item) => <div key={item.id}><span><strong><Badge small icon={categoryIcon(item.category)} color={swatch(item.category?.color)} />{item.category?.name ?? "دستهٔ حذف‌شده"}</strong><small><Money amount={item.spent} compact /> از <Money amount={item.limit} compact /></small></span><Progress value={item.share} color={swatch(item.category?.color)} over={item.spent > item.limit} /></div>)}</div> : <p className="hint">برای دسته‌های پرخرجت سقف بگذار تا اینجا پیشرفتش را ببینی.</p>}
      </Card>,
    people: <PeopleCard people={plans?.people ?? null} />,
    goals: plans && <GoalsCard goals={plans.goals} onSaved={onSaved} />,
  };

  // One column puts the side below everything, so the accounts and the latest transactions move up, unless the user has arranged the cards.
  const first: CardId[] = ["pending", "accounts", "review", "insights", "recent"]; const moved = usePhone() && layout.main.join() === DEFAULT_LAYOUT.main.join() && layout.side.join() === DEFAULT_LAYOUT.side.join();
  const main = moved ? [...first, ...layout.main.filter((id) => !first.includes(id))] : layout.main; const side = moved ? layout.side.filter((id) => !first.includes(id)) : layout.side;

  return <div className="overview">
    <DailyHero book={book} rules={plans.rules} reserve={reserve} total={total} day={daily(book, { rules: plans.rules ?? [], installments: plans.installments, people: plans.people ?? [], cheques: plans.cheques }, rows, calendar, reserve.amount)}>
      <dl><div><dt><Icon name="down" size={15} />درآمد {monthLabel(month, calendar)}</dt><dd><Money amount={sums.income} compact /><Delta now={sums.income} before={soFar.income} /></dd></div><div><dt><Icon name="up" size={15} />هزینه</dt><dd><Money amount={sums.expense} compact /><Delta now={sums.expense} before={soFar.expense} /></dd></div><div><dt><Icon name="coins" size={15} />باقی‌ماندهٔ ماه</dt><dd><Money amount={sums.net} compact />{sums.income > 0 && <small className="delta">{percent.format(sums.net / sums.income * 100)}٪ درآمد</small>}</dd></div></dl>
    </DailyHero>
    {holdings && <NetWorth worth={netWorth(book, holdings, prices ?? {})} />}
    <div className="overview__main">{main.map((id) => <Fragment key={id}>{cards[id]}</Fragment>)}</div>
    <div className="overview__side">{side.map((id) => <Fragment key={id}>{cards[id]}</Fragment>)}</div>
    {opened && <OpenTransaction key={opened.id} book={book} row={opened} onClose={() => setOpened(null)} onSaved={onSaved} />}
    {review && <MonthReview book={book} month={before} onClose={() => setReview(false)} />}
  </div>;
}

function RecentRow({ row, text, onOpen }: { row: Transaction; text: ReturnType<typeof describe>; onOpen: () => void }) {
  const { formatDate } = useCurrency();
  return <TransactionRow row={row} {...text} onClick={onOpen} detail={`${text.detail} · ${formatDate(row.occurred_on)}`} />;
}

function Delta({ now, before }: { now: number; before: number }) {
  if (!before || !now) return null;
  const change = (now - before) / before * 100;
  return <small className="delta" title="نسبت به همین روزها در ماه قبل">{Math.abs(change) < 1 ? "مثل ماه قبل" : `${percent.format(Math.min(999, Math.abs(change)))}٪ ${change > 0 ? "بیشتر" : "کمتر"}`}</small>;
}

/** Shown once there is something besides the accounts to add up. */
function NetWorth({ worth }: { worth: ReturnType<typeof netWorth> }) {
  const parts = [["حساب‌ها", worth.cash, "/app/accounts"], ["سرمایه‌گذاری", worth.invested, "/app/investments"], ["پس‌انداز هدف‌ها", worth.saved, "/app/goals"], ["طلب و بدهی", worth.owed, "/app/people"], ["اقساط مانده", -worth.debt, "/app/installments"]] as const;
  if (!parts.some(([, amount], index) => index && amount)) return null;
  return <section className="card networth"><div><span>دارایی خالص</span><strong><CountUp amount={worth.total} /></strong></div><ul>{parts.filter(([, amount], index) => !index || amount).map(([label, amount, href]) => <li key={href}><Link href={href}><small>{label}</small><b className={amount < 0 ? "is-negative" : ""}><Money amount={amount} compact /></b></Link></li>)}</ul></section>;
}
