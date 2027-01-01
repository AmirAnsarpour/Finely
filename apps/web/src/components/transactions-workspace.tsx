"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { DateField } from "@/components/app-date-picker";
import { useCurrency } from "@/components/currency-provider";
import { Card, EmptyState, Loading, Money, PageHeader, TransactionRow } from "@/components/panel";
import { OpenTransaction } from "@/components/open-transaction";
import { TransactionDialog } from "@/components/transaction-dialog";
import { AppButton, AppInput, AppSelect, Field, Segmented } from "@/components/ui-controls";
import { Icon } from "@/components/icons";
import { active, byId, categoryOptions, findTransactions, loadBook, loaderFor, loadTransactions, NO_CATEGORY, NO_FILTERS, PAGE, swatch, totals, TRANSACTION_TYPES, type Book, type Filters, type Transaction } from "@/lib/finance";
import { categoryIcon } from "@/lib/category-icon";
import { downloadCsv } from "@/lib/csv";
import { waitingOf } from "@/lib/outbox";
import { useAction, useQuery, useSessionState, useSettled } from "@/lib/hooks";
import { shiftDay, today } from "@/lib/dates";
import { knownTags } from "@/lib/insights";
import { changeWithUndo, removeWithUndo, showToast } from "@/lib/undo";

const number = new Intl.NumberFormat("fa-IR");

/** Title, detail line, icon and colour of a transaction, shared by every list that shows one. */
export function describe(row: Transaction, accounts: Map<string, { name: string }>, categories: Map<string, { name: string; color: string; icon: string | null; parent_id?: string | null }>) {
  const account = accounts.get(row.account_id ?? "")?.name ?? "بدون حساب"; const category = categories.get(row.category_id ?? "");
  if (row.transaction_type === "transfer") return { title: row.note || "انتقال", detail: `${account} ← ${accounts.get(row.to_account_id ?? "")?.name ?? "بدون حساب"}`, color: "#8a93a3", icon: "swap" as const };
  const name = category?.name ?? NO_CATEGORY; const main = categories.get(category?.parent_id ?? "")?.name;
  return { title: row.note || name, detail: [row.note ? main ? `${main} › ${name}` : name : main, account, row.split_id && "بخشی از یک خرج"].filter(Boolean).join(" · "), color: swatch(category?.color), icon: categoryIcon(category) };
}

export function TransactionsWorkspace() {
  const { ready, calendar } = useCurrency(); const { data, error, reload } = useQuery(loadBook[calendar]);
  const [dialog, setDialog] = useState<Transaction | "new" | null>(null);
  return <>
    <PageHeader title="تراکنش‌ها" description="درآمد، هزینه و انتقال بین حساب‌ها"><AppButton icon="plus" className="in-tabbar" disabled={!data || !ready} onClick={() => setDialog("new")}>ثبت تراکنش</AppButton></PageHeader>
    {data && ready ? <TransactionList book={data} onSelect={setDialog} /> : <Loading shape="filters" error={error} retry={reload} />}
    {data && dialog === "new" && <TransactionDialog book={data} onClose={() => setDialog(null)} onSaved={reload} />}
    {data && dialog && dialog !== "new" && <OpenTransaction key={dialog.id} book={data} row={dialog} onClose={() => setDialog(null)} onSaved={reload} />}
  </>;
}

/** Search also looks at names, which come from the book; every other list is the same for the same filters, so it is remembered. */
const listLoader = (filters: Filters, pages: number, book: Book) => filters.search.trim() ? () => findTransactions(filters, pages, book) : loaderFor(`list/${JSON.stringify([filters, pages])}`, () => findTransactions(filters, pages, book));

function TransactionList({ book, onSelect }: { book: Book; onSelect: (row: Transaction) => void }) {
  const { formatDate } = useCurrency(); const { busy, error: failure, run } = useAction();
  const [filters, setFilters] = useSessionState<Filters>("filters", NO_FILTERS); const { search, type, account, category, tag, from, to } = filters; const [pages, setPages] = useState(1); const [picked, setPicked] = useState<Set<string> | null>(null);
  const [more, setMore] = useState(Boolean(tag !== "all" || from || to)); const change = (next: Partial<Filters>) => { setFilters((old) => ({ ...old, ...next })); setPages(1); };
  const filtered = Object.entries(NO_FILTERS).some(([key, value]) => filters[key as keyof Filters] !== value); const tags = useMemo(() => knownTags(book), [book]);
  const hidden = [account !== "all", category !== "all", tag !== "all", from, to].filter(Boolean).length; // set in the part that a phone keeps folded
  const accounts = useMemo(() => byId(book.accounts), [book]); const categories = useMemo(() => byId(book.categories), [book]);
  const settled = useSettled(search); const load = useMemo(() => listLoader({ search: settled, type, account, category, tag, from, to }, pages, book), [settled, type, account, category, tag, from, to, pages, book]);
  const { data, error, stale, reload } = useQuery(load, { keep: true });
  const rows = useMemo(() => data?.rows ?? [], [data]);
  const days = useMemo(() => { const groups = new Map<string, Transaction[]>(); for (const row of rows) { const day = groups.get(row.occurred_on); if (day) day.push(row); else groups.set(row.occurred_on, [row]); } return [...groups]; }, [rows]);
  const now = today(); const yesterday = shiftDay(now, -1); const chosen = picked ? rows.filter((row) => picked.has(row.id)) : [];
  // What was never sent cannot be changed on the server together with the others.
  const toggle = (id: string) => !waitingOf(id) && setPicked((old) => { const next = new Set(old); if (!next.delete(id)) next.add(id); return next; });

  if (!book.count) return <Card><EmptyState icon="list" title="هنوز تراکنشی ثبت نشده"><p>با دکمهٔ «ثبت تراکنش» اولین درآمد یا هزینه‌ات را وارد کن. اگر از اپ دیگری آمده‌ای، از <Link className="text-link" href="/app/settings">تنظیمات</Link> فایل اکسلش را بیاور.</p></EmptyState></Card>;
  return <>
    <div className={`filters${more ? " is-open" : ""}`}>
      <label className="search"><Icon name="search" size={18} /><AppInput type="search" aria-label="جست‌وجو در تراکنش‌ها" placeholder="جست‌وجو…" value={search} onChange={(event) => change({ search: event.target.value })} /></label>
      <Segmented label="نوع" value={type} onChange={(value) => change({ type: value, category: "all" })} options={[["all", "همه"], ...Object.entries(TRANSACTION_TYPES) as [Transaction["transaction_type"], string][]]} />
      <AppSelect aria-label="حساب" value={account} onValueChange={(value) => change({ account: value })} options={[{ value: "all", label: "همهٔ حساب‌ها" }, ...book.accounts.map((item) => ({ value: item.id, label: item.name }))]} />
      {type !== "transfer" && <AppSelect aria-label="دسته" value={category} onValueChange={(value) => change({ category: value })} options={[{ value: "all", label: "همهٔ دسته‌ها" }, ...categoryOptions(book.categories.filter((item) => type === "all" || item.category_type === type))]} />}
      <div className="filters__more"><AppButton variant="ghost" icon="filter" aria-expanded={more} className="filters__toggle" onClick={() => setMore(!more)}><span>تاریخ و برچسب</span><span>فیلترها</span>{hidden > 0 && <i className="count">{number.format(hidden)}</i>}</AppButton>{filtered && <AppButton variant="ghost" icon="close" className="filters__clear" onClick={() => { setFilters(NO_FILTERS); setPages(1); setMore(false); }}>پاک کردن فیلترها</AppButton>}<AppButton variant="ghost" icon="check" aria-pressed={Boolean(picked)} disabled={!rows.length} onClick={() => setPicked(picked ? null : new Set())}>{picked ? "پایان انتخاب" : "انتخاب"}</AppButton><AppButton variant="ghost" icon="download" disabled={busy || !rows.length} onClick={() => void run(async () => downloadCsv(`finely-${now}.csv`, await loadTransactions(filters, book), book, formatDate))}>{busy ? "در حال آماده‌سازی…" : "خروجی CSV"}</AppButton></div>
    </div>
    {more && <Card className="filter-card"><DateField label="از تاریخ" optional value={from} onChange={(value) => change({ from: value })} /><DateField label="تا تاریخ" optional value={to} onChange={(value) => change({ to: value })} />
      <Field label="برچسب"><AppSelect value={tag} onValueChange={(value) => change({ tag: value })} options={[{ value: "all", label: tags.length ? "همهٔ برچسب‌ها" : "هنوز برچسبی نداری" }, ...tags.map((item) => ({ value: item, label: item }))]} /></Field></Card>}
    {failure && <p className="message is-error" role="alert">{failure}</p>}
    {!data ? <Loading shape="list" error={error} retry={reload} /> : <Card className={`card--list${stale ? " is-stale" : ""}`}>
      <div className="list-summary" aria-live="polite"><span>{number.format(data.count)} تراکنش</span><span>درآمد <b className="is-positive"><Money amount={data.income} compact /></b></span><span>هزینه <b><Money amount={data.expense} compact /></b></span></div>
      {error && <p className="message is-error" role="alert">{error}</p>}
      {!rows.length && <EmptyState icon="search" title="چیزی پیدا نشد"><p>جست‌وجو یا فیلترها را تغییر بده.</p></EmptyState>}
      {days.map(([date, items]) => { const { net } = totals(items); return <section className="day" key={date}><header><h3>{date === now ? "امروز" : date === yesterday ? "دیروز" : formatDate(date)}</h3>{net !== 0 && <Money amount={net} sign={net > 0 ? "+" : "−"} />}</header>{items.map((row) => <TransactionRow key={row.id} row={row} {...describe(row, accounts, categories)} selected={picked ? picked.has(row.id) : undefined} onClick={() => picked ? toggle(row.id) : onSelect(row)} />)}</section>; })}
      {rows.length < data.count && <div className="more"><AppButton variant="soft" disabled={stale} onClick={() => setPages(Math.ceil((rows.length + 1) / PAGE))}>نمایش بیشتر</AppButton></div>}
    </Card>}
    {picked && <BulkBar book={book} rows={chosen} all={rows.length} onAll={() => setPicked(new Set(rows.map((row) => row.id)))} onDone={() => setPicked(null)} />}
  </>;
}

/** What can be done with several transactions at once. Every change can be taken back. */
function BulkBar({ book, rows, all, onAll, onDone }: { book: Book; rows: Transaction[]; all: number; onAll: () => void; onDone: () => void }) {
  const { busy, error, run } = useAction(); const kinds = new Set(rows.map((row) => row.transaction_type)); const mixed = kinds.has("income") && kinds.has("expense");
  const kindOf = byId(book.categories); const options = categoryOptions(active(book.categories).filter((item) => kinds.has(item.category_type))).map(({ value, label }) => ({ value, label: mixed ? `${label} (${TRANSACTION_TYPES[kindOf.get(value)!.category_type]})` : label }));
  const change = (what: string, fits: Transaction[], values: Partial<Transaction>) => void run(async () => {
    const left = rows.length - fits.length; const rest = left ? ` ${number.format(left)} مورد به این انتخاب نمی‌خورد و دست نخورد.` : "";
    if (fits.length) await changeWithUndo(`${what} ${number.format(fits.length)} تراکنش عوض شد.${rest}`, "transactions", fits, values); else showToast({ text: "هیچ‌کدام به این انتخاب نمی‌خورد." });
    onDone();
  });
  return <div className="bulk" role="region" aria-label="کار با انتخاب‌شده‌ها">
    <strong aria-live="polite">{rows.length ? `${number.format(rows.length)} انتخاب` : "روی تراکنش‌ها بزن"}</strong>
    {rows.length < all && <AppButton variant="ghost" onClick={onAll}>همهٔ {number.format(all)} مورد</AppButton>}
    <AppSelect aria-label="دستهٔ تازه" value="" placeholder="تغییر دسته" disabled={busy || !options.length} options={options} onValueChange={(id) => { const { category_type } = book.categories.find((item) => item.id === id)!; change("دستهٔ", rows.filter((row) => row.transaction_type === category_type), { category_id: id }); }} />
    <AppSelect aria-label="حساب تازه" value="" placeholder="تغییر حساب" disabled={busy || !rows.length} options={active(book.accounts).map((item) => ({ value: item.id, label: item.name }))} onValueChange={(id) => change("حساب", rows.filter((row) => row.to_account_id !== id), { account_id: id })} />
    <AppButton variant="danger" disabled={busy || !rows.length} onClick={() => void run(async () => { await removeWithUndo(`${number.format(rows.length)} تراکنش حذف شد.`, "transactions", rows.map((row) => row.id)); onDone(); })}>حذف</AppButton>
    <AppButton variant="ghost" onClick={onDone}>انصراف</AppButton>
    {error && <p className="message is-error" role="alert">{error}</p>}
  </div>;
}
