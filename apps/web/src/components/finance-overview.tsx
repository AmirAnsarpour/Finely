"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { cachedQuery, peekQuery } from "@/lib/client-query-cache";
import { PanelSkeleton } from "@/components/panel-skeleton";
import { useCurrency } from "@/components/currency-provider";

type Transaction = {
  id: string;
  transaction_type: "income" | "expense" | "transfer";
  amount: number;
  occurred_on: string;
  note: string;
};

export function FinanceOverview() {
  const { format, formatCompact, formatDate, label: currencyLabel } = useCurrency();
  const supabase = useMemo(() => createClient(), []);
  const initialTransactions = peekQuery<Transaction[]>("overview:transactions");
  const [transactions, setTransactions] = useState<Transaction[]>(() => initialTransactions ?? []);
  const [status, setStatus] = useState(initialTransactions ? "" : "loading");

  useEffect(() => {
    void (async () => {
      try {
        const data = await cachedQuery("overview:transactions", async () => {
          const result = await supabase.from("transactions").select("id,transaction_type,amount,occurred_on,note").order("occurred_on", { ascending: false });
          if (result.error) throw result.error;
          return result.data as Transaction[];
        });
        setTransactions(data);
        setStatus("");
      } catch (error) { setStatus("دریافت داده‌ها ناموفق بود: " + (error instanceof Error ? error.message : "خطای نامشخص")); }
    })();
  }, [supabase]);

  const totals = transactions.reduce((value, transaction) => ({
    income: value.income + (transaction.transaction_type === "income" ? Number(transaction.amount) : 0),
    expense: value.expense + (transaction.transaction_type === "expense" ? Number(transaction.amount) : 0),
  }), { income: 0, expense: 0 });
  const balance = totals.income - totals.expense;

  if (status === "loading") return <PanelSkeleton rows={4} />;

  return <>
    <div className="overview-summary">
      <article className="overview-summary__balance" data-tooltip={`${format(balance)} ${currencyLabel}`} tabIndex={0}><span>ماندهٔ ثبت‌شده</span><strong>{formatCompact(balance)}</strong><small>{currencyLabel}</small></article>
      <article className="overview-summary__stat" data-tooltip={`${format(totals.income)} ${currencyLabel}`} tabIndex={0}><span>کل درآمد</span><strong className="positive">{formatCompact(totals.income)}</strong><small>{currencyLabel}</small></article>
      <article className="overview-summary__stat" data-tooltip={`${format(totals.expense)} ${currencyLabel}`} tabIndex={0}><span>کل هزینه</span><strong className="negative">{formatCompact(totals.expense)}</strong><small>{currencyLabel}</small></article>
    </div>
    <section className="transaction-list panel-section">
      <div className="transaction-list__heading"><p className="eyebrow">RECENT ACTIVITY</p><span>{transactions.length} تراکنش ثبت‌شده</span></div>
      {status && <p className="transaction-list__empty">{status}</p>}
      {!status && !transactions.length && <div className="empty-state"><h2>هنوز چیزی برای دیدن نیست.</h2><p>اولین تراکنشت را ثبت کن تا تصویر مالی‌ات اینجا شکل بگیرد.</p><Link href="/app/transactions">ثبت تراکنش</Link></div>}
      {transactions.slice(0, 20).map((transaction) => <article className="transaction-row" key={transaction.id}>
        <div><strong>{transaction.note || (transaction.transaction_type === "income" ? "درآمد" : transaction.transaction_type === "expense" ? "هزینه" : "انتقال")}</strong><span>{formatDate(transaction.occurred_on)}</span></div>
        <b className={transaction.transaction_type === "income" ? "positive" : transaction.transaction_type === "expense" ? "negative" : ""}>{transaction.transaction_type === "income" ? "+" : transaction.transaction_type === "expense" ? "−" : "↔"} {format(transaction.amount)} {currencyLabel}</b>
      </article>)}
    </section>
  </>;
}
