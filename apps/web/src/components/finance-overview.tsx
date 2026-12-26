"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { SpendChart } from "@/components/charts";
import { useCurrency } from "@/components/currency-provider";
import { Card, EmptyState, Loading, Money, PageHeader, Progress, TransactionRow } from "@/components/panel";
import { TransactionDialog } from "@/components/transaction-dialog";
import { describe } from "@/components/transactions-workspace";
import { AppButton } from "@/components/ui-controls";
import { active, balances, byId, loadBudgets, loadLedger, sumByCategory, swatch, totals, ACCOUNT_TYPES, type Budget, type Ledger, type Transaction } from "@/lib/finance";
import { useQuery } from "@/lib/hooks";
import { dateParts, daysInMonth, monthKey, monthLabel, shiftMonth, today } from "@/lib/dates";

const loadOverview = async () => { const [ledger, budgets] = await Promise.all([loadLedger(), loadBudgets()]); return { ledger, budgets }; };

export function FinanceOverview() {
  const { data, error, reload } = useQuery(loadOverview); const { ready } = useCurrency(); const [adding, setAdding] = useState(false);
  return <>
    <PageHeader title="نمای کلی" description="وضعیت پولت در یک نگاه"><AppButton icon="plus" disabled={!data || !ready} onClick={() => setAdding(true)}>ثبت تراکنش</AppButton></PageHeader>
    {data && ready ? <Overview {...data} onAdd={() => setAdding(true)} /> : <Loading error={error} retry={reload} />}
    {data && adding && <TransactionDialog ledger={data.ledger} onClose={() => setAdding(false)} onSaved={reload} />}
  </>;
}

function Overview({ ledger, budgets, onAdd }: { ledger: Ledger; budgets: Budget[]; onAdd: () => void }) {
  const { calendar } = useCurrency(); const now = today(); const month = monthKey(now, calendar); const before = shiftMonth(month, -1);
  const { byAccount, total } = useMemo(() => balances(ledger), [ledger]);
  const inMonth = (key: string) => ledger.transactions.filter((row) => monthKey(row.occurred_on, calendar) === key);
  const current = inMonth(month); const previous = inMonth(before);
  const sums = totals(current); const days = Math.max(daysInMonth(month, calendar), daysInMonth(before, calendar));
  const running = (rows: Transaction[], length: number) => { const daily = Array<number>(length).fill(0); for (const row of rows) if (row.transaction_type === "expense") { const day = dateParts(row.occurred_on, calendar).d; if (day <= length) daily[day - 1] += Number(row.amount); } let sum = 0; return daily.map((value) => sum += value); };
  const accounts = byId(ledger.accounts); const categories = byId(ledger.categories);
  const spent = new Map(sumByCategory(current, "expense", ledger.categories).map((item) => [item.id, item]));
  const tracked = budgets.map((budget) => ({ ...budget, category: categories.get(budget.category_id), spent: spent.get(budget.category_id)?.amount ?? 0 })).sort((a, b) => b.spent / b.monthly_limit - a.spent / a.monthly_limit).slice(0, 4);

  return <div className="overview">
    <section className="hero-card">
      <div><span>موجودی کل</span><strong><Money amount={total} /></strong></div>
      <dl><div><dt>درآمد {monthLabel(month, calendar)}</dt><dd><Money amount={sums.income} compact /></dd></div><div><dt>هزینه</dt><dd><Money amount={sums.expense} compact /></dd></div><div><dt>باقی‌ماندهٔ ماه</dt><dd><Money amount={sums.net} compact /></dd></div></dl>
    </section>
    <div className="overview__main">
      <Card title="روند هزینه">{sums.expense || totals(previous).expense ? <SpendChart current={running(current, dateParts(now, calendar).d)} previous={running(previous, daysInMonth(before, calendar))} days={days} /> : <p className="hint">با ثبت اولین هزینه، روند این ماه را در کنار ماه قبل می‌بینی.</p>}</Card>
      <Card title="تراکنش‌های اخیر" aside={<Link href="/app/transactions">همه</Link>} className="card--list">
        {ledger.transactions.length ? ledger.transactions.slice(0, 7).map((row) => <RecentRow key={row.id} row={row} text={describe(row, accounts, categories)} />) : <EmptyState icon="list" title="هنوز چیزی ثبت نشده"><p>با اولین تراکنش، تصویر مالی‌ات اینجا شکل می‌گیرد.</p><AppButton icon="plus" onClick={onAdd}>ثبت اولین تراکنش</AppButton></EmptyState>}
      </Card>
    </div>
    <div className="overview__side">
      <Card title="حساب‌ها" aside={<Link href="/app/accounts">مدیریت</Link>} className="card--list">
        {active(ledger.accounts).map((account) => <div className="row row--slim" key={account.id}><i className="dot" style={{ background: swatch(account.color) }} /><span className="row__text"><strong>{account.name}</strong><small>{ACCOUNT_TYPES[account.account_type]}</small></span><b><Money amount={byAccount.get(account.id) ?? 0} /></b></div>)}
        {!active(ledger.accounts).length && <p className="hint">هنوز حسابی نساخته‌ای.</p>}
      </Card>
      <Card title="بودجهٔ این ماه" aside={<Link href="/app/budgets">همه</Link>}>
        {tracked.length ? <div className="meters">{tracked.map((item) => <div key={item.id}><span><strong>{item.category?.name ?? "دستهٔ حذف‌شده"}</strong><small><Money amount={item.spent} compact /> از <Money amount={item.monthly_limit} compact /></small></span><Progress value={item.spent / item.monthly_limit * 100} over={item.spent > item.monthly_limit} /></div>)}</div> : <p className="hint">برای دسته‌های پرخرجت سقف بگذار تا اینجا پیشرفتش را ببینی.</p>}
      </Card>
    </div>
  </div>;
}

function RecentRow({ row, text }: { row: Transaction; text: ReturnType<typeof describe> }) {
  const { formatDate } = useCurrency();
  return <TransactionRow row={row} {...text} detail={`${text.detail} · ${formatDate(row.occurred_on)}`} />;
}
