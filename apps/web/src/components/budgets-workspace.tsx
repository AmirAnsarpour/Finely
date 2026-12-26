"use client";

import { FormEvent, useState } from "react";
import { useCurrency } from "@/components/currency-provider";
import { Card, Dialog, EmptyState, Loading, Money, PageHeader, Progress } from "@/components/panel";
import { AppAmountInput, AppButton, AppSelect, DeleteButton, Field } from "@/components/ui-controls";
import { createClient } from "@/lib/supabase/client";
import { must, UserError } from "@/lib/errors";
import { active, byId, currentUserId, loadBudgets, loadLedger, sumByCategory, swatch, type Budget, type Category } from "@/lib/finance";
import { useAction, useQuery } from "@/lib/hooks";
import { monthKey, monthLabel, today } from "@/lib/dates";

const loadBudgetPage = async () => { const [ledger, budgets] = await Promise.all([loadLedger(), loadBudgets()]); return { ledger, budgets }; };

export function BudgetsWorkspace() {
  const { data, error, reload } = useQuery(loadBudgetPage); const { ready, calendar } = useCurrency(); const [dialog, setDialog] = useState<Budget | "new" | null>(null);
  const month = ready ? monthKey(today(), calendar) : ""; // the clock is only read in the browser
  const spent = new Map(data ? sumByCategory(data.ledger.transactions.filter((row) => monthKey(row.occurred_on, calendar) === month), "expense", data.ledger.categories).map((item) => [item.id, item.amount]) : []);
  const categories = byId(data?.ledger.categories ?? []); const used = new Set(data?.budgets.map((item) => item.category_id));
  const free = active(data?.ledger.categories ?? []).filter((item) => item.category_type === "expense" && !used.has(item.id));
  const limit = data?.budgets.reduce((sum, item) => sum + Number(item.monthly_limit), 0) ?? 0; const total = data?.budgets.reduce((sum, item) => sum + (spent.get(item.category_id) ?? 0), 0) ?? 0;
  return <>
    <PageHeader title="بودجه" description={month ? `سقف هزینهٔ هر دسته در ${monthLabel(month, calendar)}` : "سقف هزینهٔ هر دسته"}><AppButton icon="plus" disabled={!ready || !free.length} onClick={() => setDialog("new")}>بودجهٔ تازه</AppButton></PageHeader>
    {!data || !ready ? <Loading error={error} retry={reload} /> : !data.budgets.length ? <Card><EmptyState icon="budget" title="هنوز بودجه‌ای نداری"><p>{free.length ? "از یک دستهٔ پرخرج مثل خوراک شروع کن." : "اول یک دستهٔ هزینه بساز، بعد برایش سقف بگذار."}</p></EmptyState></Card> : <>
      <section className="hero-card"><div><span>{total > limit ? "بیشتر از سقف" : "باقی‌ماندهٔ بودجه"}</span><strong><Money amount={Math.abs(limit - total)} /></strong></div><dl><div><dt>خرج‌شده</dt><dd><Money amount={total} compact /></dd></div><div><dt>کل سقف</dt><dd><Money amount={limit} compact /></dd></div></dl></section>
      <div className="tiles">{data.budgets.map((budget) => { const category = categories.get(budget.category_id); const amount = spent.get(budget.category_id) ?? 0; const rest = budget.monthly_limit - amount; return <button type="button" className="card tile" key={budget.id} onClick={() => setDialog(budget)}>
        <span className="tile__head"><i className="dot" style={{ background: swatch(category?.color) }} /><strong>{category?.name ?? "دستهٔ حذف‌شده"}</strong></span>
        <span className="tile__line"><b><Money amount={amount} compact /></b><small>از <Money amount={budget.monthly_limit} compact /></small></span>
        <Progress value={amount / budget.monthly_limit * 100} over={rest < 0} />
        <small className={rest < 0 ? "is-negative" : ""}><Money amount={Math.abs(rest)} /> {rest < 0 ? "بیشتر از سقف" : "باقی مانده"}</small>
      </button>; })}</div></>}
    {dialog && <BudgetDialog key={dialog === "new" ? "new" : dialog.id} initial={dialog === "new" ? undefined : dialog} categories={dialog === "new" ? free : [categories.get(dialog.category_id), ...free].filter((item) => item !== undefined)} onClose={() => setDialog(null)} onSaved={reload} />}
  </>;
}

function BudgetDialog({ initial, categories, onClose, onSaved }: { initial?: Budget; categories: Category[]; onClose: () => void; onSaved: () => void }) {
  const { label, toInput, toStorage } = useCurrency(); const { busy, error, run } = useAction();
  const [category, setCategory] = useState(initial?.category_id ?? categories[0]?.id ?? ""); const [limit, setLimit] = useState(initial ? toInput(initial.monthly_limit) : "");
  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      const monthly_limit = toStorage(limit, initial?.monthly_limit); if (!monthly_limit) throw new UserError("سقف ماهانه را وارد کن.");
      const values = { category_id: category, monthly_limit }; const table = createClient().from("budgets");
      must(initial ? await table.update(values).eq("id", initial.id) : await table.insert({ user_id: await currentUserId(), ...values }));
      onSaved(); onClose();
    });
  }
  const remove = () => void run(async () => { must(await createClient().from("budgets").delete().eq("id", initial!.id)); onSaved(); onClose(); });
  return <Dialog title={initial ? "ویرایش بودجه" : "بودجهٔ تازه"} onClose={onClose}><form className="form" onSubmit={submit}>
    <Field label="دسته" wide><AppSelect value={category} onValueChange={setCategory} options={categories.map((item) => ({ value: item.id, label: item.name }))} /></Field>
    <Field label={`سقف ماهانه (${label})`} wide><AppAmountInput value={limit} onValueChange={setLimit} required /></Field>
    {error && <p className="message is-error" role="alert">{error}</p>}
    <footer className="form__footer">{initial && <DeleteButton onDelete={remove} disabled={busy} label="حذف بودجه" />}<AppButton disabled={busy}>{busy ? "در حال ذخیره…" : "ذخیره"}</AppButton></footer>
  </form></Dialog>;
}
