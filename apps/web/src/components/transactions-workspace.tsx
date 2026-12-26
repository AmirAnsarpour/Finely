"use client";

import { useMemo, useState } from "react";
import { useCurrency } from "@/components/currency-provider";
import { Card, EmptyState, Loading, Money, PageHeader, TransactionRow } from "@/components/panel";
import { TransactionDialog } from "@/components/transaction-dialog";
import { AppButton, AppInput, AppSelect, Segmented } from "@/components/ui-controls";
import { Icon } from "@/components/icons";
import { byId, loadLedger, NO_CATEGORY, swatch, totals, TRANSACTION_TYPES, type Ledger, type Transaction } from "@/lib/finance";
import { useQuery } from "@/lib/hooks";
import { today } from "@/lib/dates";

const PAGE = 50;
const number = new Intl.NumberFormat("fa-IR");

/** Title, detail line and colour of a transaction, shared by every list that shows one. */
export function describe(row: Transaction, accounts: Map<string, { name: string }>, categories: Map<string, { name: string; color: string }>) {
  const account = accounts.get(row.account_id ?? "")?.name ?? "بدون حساب"; const category = categories.get(row.category_id ?? "");
  if (row.transaction_type === "transfer") return { title: row.note || "انتقال", detail: `${account} ← ${accounts.get(row.to_account_id ?? "")?.name ?? "بدون حساب"}`, color: "#8a93a3" };
  const name = category?.name ?? NO_CATEGORY;
  return { title: row.note || name, detail: row.note ? `${name} · ${account}` : account, color: swatch(category?.color) };
}

export function TransactionsWorkspace() {
  const { data, error, reload } = useQuery(loadLedger); const { ready } = useCurrency();
  const [dialog, setDialog] = useState<Transaction | "new" | null>(null);
  return <>
    <PageHeader title="تراکنش‌ها" description="درآمد، هزینه و انتقال بین حساب‌ها"><AppButton icon="plus" disabled={!data || !ready} onClick={() => setDialog("new")}>ثبت تراکنش</AppButton></PageHeader>
    {data && ready ? <TransactionList ledger={data} onSelect={setDialog} /> : <Loading error={error} retry={reload} />}
    {data && dialog && <TransactionDialog key={dialog === "new" ? "new" : dialog.id} ledger={data} initial={dialog === "new" ? undefined : dialog} onClose={() => setDialog(null)} onSaved={reload} />}
  </>;
}

function TransactionList({ ledger, onSelect }: { ledger: Ledger; onSelect: (row: Transaction) => void }) {
  const { formatDate } = useCurrency();
  const [search, setSearch] = useState(""); const [type, setType] = useState<"all" | Transaction["transaction_type"]>("all"); const [account, setAccount] = useState("all"); const [category, setCategory] = useState("all"); const [limit, setLimit] = useState(PAGE);
  const accounts = useMemo(() => byId(ledger.accounts), [ledger.accounts]); const categories = useMemo(() => byId(ledger.categories), [ledger.categories]);
  const rows = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("fa");
    return ledger.transactions.filter((row) => (type === "all" || row.transaction_type === type) && (account === "all" || row.account_id === account || row.to_account_id === account) && (category === "all" || row.category_id === category)
      && (!term || [row.note, categories.get(row.category_id ?? "")?.name, accounts.get(row.account_id ?? "")?.name].some((text) => text?.toLocaleLowerCase("fa").includes(term))));
  }, [ledger.transactions, search, type, account, category, accounts, categories]);
  const days = useMemo(() => {
    const groups = new Map<string, Transaction[]>();
    for (const row of rows) groups.set(row.occurred_on, [...groups.get(row.occurred_on) ?? [], row]);
    return [...groups];
  }, [rows]);
  // Whole days only, so a day's total always covers every row listed under it.
  const visible: typeof days = []; let shown = 0;
  for (const day of days) { if (shown >= limit) break; visible.push(day); shown += day[1].length; }
  const sums = totals(rows); const now = today();

  if (!ledger.transactions.length) return <Card><EmptyState icon="list" title="هنوز تراکنشی ثبت نشده"><p>با دکمهٔ «ثبت تراکنش» اولین درآمد یا هزینه‌ات را وارد کن.</p></EmptyState></Card>;
  return <>
    <div className="filters">
      <label className="search"><Icon name="search" size={18} /><AppInput type="search" aria-label="جست‌وجو در تراکنش‌ها" placeholder="جست‌وجو…" value={search} onChange={(event) => { setSearch(event.target.value); setLimit(PAGE); }} /></label>
      <Segmented label="نوع" value={type} onChange={(value) => { setType(value); setCategory("all"); setLimit(PAGE); }} options={[["all", "همه"], ...Object.entries(TRANSACTION_TYPES) as [Transaction["transaction_type"], string][]]} />
      <AppSelect aria-label="حساب" value={account} onValueChange={setAccount} options={[{ value: "all", label: "همهٔ حساب‌ها" }, ...ledger.accounts.map((item) => ({ value: item.id, label: item.name }))]} />
      {type !== "transfer" && <AppSelect aria-label="دسته" value={category} onValueChange={setCategory} options={[{ value: "all", label: "همهٔ دسته‌ها" }, ...ledger.categories.filter((item) => type === "all" || item.category_type === type).map((item) => ({ value: item.id, label: item.name }))]} />}
    </div>
    <Card className="card--list">
      <div className="list-summary"><span>{number.format(rows.length)} تراکنش</span><span>درآمد <b className="is-positive"><Money amount={sums.income} compact /></b></span><span>هزینه <b><Money amount={sums.expense} compact /></b></span></div>
      {!rows.length && <EmptyState icon="search" title="چیزی پیدا نشد"><p>جست‌وجو یا فیلترها را تغییر بده.</p></EmptyState>}
      {visible.map(([date, items]) => { const { net } = totals(items); return <section className="day" key={date}><header><h3>{date === now ? "امروز" : formatDate(date)}</h3>{net !== 0 && <Money amount={net} sign={net > 0 ? "+" : "−"} />}</header>{items.map((row) => <TransactionRow key={row.id} row={row} {...describe(row, accounts, categories)} onClick={() => onSelect(row)} />)}</section>; })}
      {shown < rows.length && <div className="more"><AppButton variant="soft" onClick={() => setLimit(shown + PAGE)}>نمایش بیشتر</AppButton></div>}
    </Card>
  </>;
}
