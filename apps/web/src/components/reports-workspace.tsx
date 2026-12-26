"use client";

import { useMemo, useState } from "react";
import { FlowChart } from "@/components/charts";
import { useCurrency } from "@/components/currency-provider";
import { Card, EmptyState, Loading, Money, PageHeader, Progress, TransactionRow } from "@/components/panel";
import { describe } from "@/components/transactions-workspace";
import { AppButton } from "@/components/ui-controls";
import { Icon } from "@/components/icons";
import { byId, loadLedger, NO_CATEGORY, sumByCategory, totals, TRANSACTION_TYPES, type Ledger, type Transaction } from "@/lib/finance";
import { useQuery } from "@/lib/hooks";
import { dateParts, daysInMonth, monthKey, monthLabel, monthName, shiftMonth, today } from "@/lib/dates";

const percent = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 1 });
const digits = new Intl.NumberFormat("fa-IR", { useGrouping: false });

export function ReportsWorkspace() {
  const { data, error, reload } = useQuery(loadLedger); const { ready, calendar } = useCurrency();
  return data && ready ? <Reports key={calendar} ledger={data} /> : <><PageHeader title="گزارش‌ها" /><Loading error={error} retry={reload} /></>;
}

function change(value: number, before: number) {
  if (!before) return "ماه قبل داده‌ای نبود";
  const delta = (value - before) / before * 100;
  return Math.abs(delta) < 0.05 ? "بدون تغییر نسبت به ماه قبل" : `${percent.format(Math.abs(delta))}٪ ${delta > 0 ? "بیشتر" : "کمتر"} از ماه قبل`;
}

function Reports({ ledger }: { ledger: Ledger }) {
  const { calendar, formatDate } = useCurrency(); const thisMonth = monthKey(today(), calendar); const [selected, setSelected] = useState(thisMonth);
  const months = useMemo(() => { const groups = new Map<string, Transaction[]>(); for (const row of ledger.transactions) { const key = monthKey(row.occurred_on, calendar); const list = groups.get(key); if (list) list.push(row); else groups.set(key, [row]); } return groups; }, [ledger.transactions, calendar]);
  const rows = months.get(selected) ?? []; const sums = totals(rows); const before = totals(months.get(shiftMonth(selected, -1)) ?? []);
  // Twelve consecutive months ending now, or ending at the selection once it moves further back.
  const end = selected < shiftMonth(thisMonth, -11) ? selected : selected > thisMonth ? selected : thisMonth;
  const trend = Array.from({ length: 12 }, (_, index) => { const key = shiftMonth(end, index - 11); return { key, label: monthName(key, calendar), title: monthLabel(key, calendar), ...totals(months.get(key) ?? []) }; });
  const daily = Array.from({ length: daysInMonth(selected, calendar) }, (_, index) => ({ key: String(index + 1), label: index % 5 === 0 ? digits.format(index + 1) : "", title: `${digits.format(index + 1)} ${monthName(selected, calendar)}`, income: 0, expense: 0 }));
  for (const row of rows) if (row.transaction_type !== "transfer") daily[dateParts(row.occurred_on, calendar).d - 1][row.transaction_type] += Number(row.amount);
  const accounts = byId(ledger.accounts); const categories = byId(ledger.categories);
  const biggest = rows.filter((row) => row.transaction_type === "expense").sort((a, b) => Number(b.amount) - Number(a.amount)).slice(0, 5);
  const latest = [thisMonth, ...months.keys()].reduce((a, b) => a > b ? a : b);

  function download() {
    // A leading = + - @ would run as a formula in a spreadsheet.
    const cell = (value: string) => `"${(/^[=+\-@\t]/.test(value) ? `'${value}` : value).replaceAll('"', '""')}"`;
    const lines = [["تاریخ", "تاریخ میلادی", "نوع", "دسته", "حساب", "یادداشت", "مبلغ (ریال)"], ...rows.map((row) => [formatDate(row.occurred_on), row.occurred_on, TRANSACTION_TYPES[row.transaction_type], row.transaction_type === "transfer" ? "" : categories.get(row.category_id ?? "")?.name ?? NO_CATEGORY, accounts.get(row.account_id ?? "")?.name ?? "", row.note, String(row.amount)])];
    const url = URL.createObjectURL(new Blob(["\ufeff" + lines.map((line) => line.map(cell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a"); link.href = url; link.download = `finely-${selected}.csv`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <>
    <PageHeader title="گزارش‌ها" description="روند پولت را ماه‌به‌ماه ببین">
      <div className="stepper"><button type="button" className="icon-button" aria-label="ماه قبل" onClick={() => setSelected(shiftMonth(selected, -1))}><Icon name="previous" /></button><strong aria-live="polite">{monthLabel(selected, calendar)}</strong><button type="button" className="icon-button" aria-label="ماه بعد" disabled={selected >= latest} onClick={() => setSelected(shiftMonth(selected, 1))}><Icon name="next" /></button></div>
      <AppButton variant="soft" icon="download" disabled={!rows.length} onClick={download}>خروجی CSV</AppButton>
    </PageHeader>
    <div className="stats">
      <Card><span>خالص ماه</span><strong className={sums.net < 0 ? "is-negative" : ""}><Money amount={sums.net} compact /></strong><small>درآمد منهای هزینه</small></Card>
      <Card><span>درآمد</span><strong><Money amount={sums.income} compact /></strong><small>{change(sums.income, before.income)}</small></Card>
      <Card><span>هزینه</span><strong><Money amount={sums.expense} compact /></strong><small>{change(sums.expense, before.expense)}</small></Card>
      <Card><span>نرخ پس‌انداز</span><strong>{sums.income ? `${percent.format(sums.net / sums.income * 100)}٪` : "—"}</strong><small>از درآمد همین ماه</small></Card>
    </div>
    <Card title="روند ۱۲ ماه" aside={<small>برای دیدن هر ماه، روی ستونش بزن</small>}><FlowChart points={trend} selected={selected} onSelect={setSelected} caption="درآمد و هزینهٔ ۱۲ ماه" /></Card>
    {!rows.length ? <Card><EmptyState icon="chart" title={`در ${monthLabel(selected, calendar)} چیزی ثبت نشده`} /></Card> : <>
      <div className="columns"><Breakdown title="هزینه به تفکیک دسته" items={sumByCategory(rows, "expense", ledger.categories)} empty="این ماه هزینه‌ای ثبت نشده." /><Breakdown title="منابع درآمد" items={sumByCategory(rows, "income", ledger.categories)} empty="این ماه درآمدی ثبت نشده." /></div>
      <Card title="جریان روزانه"><FlowChart points={daily} caption={`درآمد و هزینهٔ روزهای ${monthLabel(selected, calendar)}`} /></Card>
      {biggest.length > 0 && <Card title="بزرگ‌ترین هزینه‌ها" className="card--list">{biggest.map((row) => { const text = describe(row, accounts, categories); return <TransactionRow key={row.id} row={row} {...text} detail={`${text.detail} · ${formatDate(row.occurred_on)}`} />; })}</Card>}
    </>}
  </>;
}

function Breakdown({ title, items, empty }: { title: string; items: ReturnType<typeof sumByCategory>; empty: string }) {
  return <Card title={title}>{items.length ? <div className="meters">{items.map((item) => <div key={item.id}><span><strong><i className="dot" style={{ background: item.color }} />{item.name}</strong><small><Money amount={item.amount} compact /> · {percent.format(item.share)}٪</small></span><Progress value={item.share} color={item.color} /></div>)}</div> : <p className="hint">{empty}</p>}</Card>;
}
