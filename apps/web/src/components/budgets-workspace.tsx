"use client";

import { FormEvent, useState } from "react";
import { ConnectHint, Thinking, useAiConfig, useUnits } from "@/components/ai-parts";
import { useCurrency } from "@/components/currency-provider";
import { Badge, Card, Dialog, EmptyState, Loading, Money, PageHeader, Progress } from "@/components/panel";
import { AppAmountInput, AppButton, AppSelect, DeleteButton, Field, type SelectOption } from "@/components/ui-controls";
import { askAi, parseBudgets, plain, PROMPTS, recentMonths, type Units } from "@/lib/ai";
import { createClient } from "@/lib/supabase/client";
import { must, UserError } from "@/lib/errors";
import { active, byId, categoryOptions, currentUserId, loadBudgets, perCalendar, readBook, sumByCategory, swatch, type Book, type Budget, type Category } from "@/lib/finance";
import { categoryIcon } from "@/lib/category-icon";
import { removeWithUndo } from "@/lib/undo";
import { useAction, useQuery } from "@/lib/hooks";
import { monthKey, monthLabel, today } from "@/lib/dates";
import { budgetStates, budgetTotals, type BudgetState } from "@/lib/insights";

const loadPage = perCalendar(async (calendar) => { const [book, budgets] = await Promise.all([readBook(calendar), loadBudgets()]); return { book, budgets }; });
const digits = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 0 });

/** Where this month is heading, once there are enough days to tell. */
export function forecastText({ forecast, limit, spent }: BudgetState) {
  if (!forecast || spent >= limit) return null;
  return forecast.overOn ? `با این روند، حدود روز ${digits.format(forecast.overOn)} از سقف رد می‌شود` : `با این روند تا آخر ماه ${digits.format(forecast.total / limit * 100)}٪ سقف خرج می‌شود`;
}

export function BudgetsWorkspace() {
  const { ready, calendar } = useCurrency(); const { data, error, reload } = useQuery(loadPage[calendar]); const [dialog, setDialog] = useState<BudgetState | "new" | null>(null); const [suggesting, setSuggesting] = useState(false);
  const month = ready ? monthKey(today(), calendar) : ""; // the clock is only read in the browser
  const items = data && month ? budgetStates(data.book, data.budgets, month) : [];
  const categories = byId(data?.book.categories ?? []); const used = new Set(data?.budgets.map((item) => item.category_id));
  const expense = active(data?.book.categories ?? []).filter((item) => item.category_type === "expense"); const free = expense.filter((item) => !used.has(item.id));
  const { limit, spent: total } = budgetTotals(items);
  return <>
    <PageHeader title="بودجه" description={month ? `سقف هزینهٔ هر دسته در ${monthLabel(month, calendar)}` : "سقف هزینهٔ هر دسته"}><AppButton variant="soft" icon="sparkle" disabled={!ready || !expense.length} onClick={() => setSuggesting(true)}>پیشنهاد بودجه</AppButton><AppButton icon="plus" disabled={!ready || !free.length} onClick={() => setDialog("new")}>بودجهٔ تازه</AppButton></PageHeader>
    {!data || !ready ? <Loading shape="hero-tiles" error={error} retry={reload} /> : !items.length ? <Card><EmptyState icon="budget" title="هنوز بودجه‌ای نداری"><p>{free.length ? "از یک دستهٔ پرخرج مثل خوراک شروع کن." : "اول یک دستهٔ هزینه بساز، بعد برایش سقف بگذار."}</p></EmptyState></Card> : <>
      <section className="hero-card"><div><span>{total > limit ? "بیشتر از سقف" : "باقی‌ماندهٔ بودجه"}</span><strong><Money amount={Math.abs(limit - total)} /></strong></div><dl><div><dt>خرج‌شده</dt><dd><Money amount={total} compact /></dd></div><div><dt>کل سقف</dt><dd><Money amount={limit} compact /></dd></div></dl></section>
      <div className="tiles">{items.map((item) => { const rest = item.limit - item.spent; const forecast = forecastText(item); return <button type="button" className="card tile tile--tint" style={{ "--tint": swatch(item.category?.color) } as React.CSSProperties} key={item.id} onClick={() => setDialog(item)}>
        <span className="tile__head"><Badge icon={categoryIcon(item.category)} color={swatch(item.category?.color)} /><strong>{item.category?.name ?? "دستهٔ حذف‌شده"}</strong>{rest >= 0 && item.share >= 80 && <i className="chip is-warning">نزدیک سقف</i>}</span>
        <span className="tile__line"><b><Money amount={item.spent} compact /></b><small>از <Money amount={item.limit} compact /></small></span>
        <Progress value={item.share} color={swatch(item.category?.color)} over={rest < 0} />
        <small className={rest < 0 ? "is-negative" : ""}><Money amount={Math.abs(rest)} /> {rest < 0 ? "بیشتر از سقف" : "باقی مانده"}</small>
        {item.carried > 0 && <small><Money amount={item.carried} compact /> از ماه قبل اضافه شده</small>}
        {forecast && <small className={item.forecast?.overOn ? "is-warning" : ""}>{forecast}</small>}
      </button>; })}</div></>}
    {dialog && <BudgetDialog key={dialog === "new" ? "new" : dialog.id} initial={dialog === "new" ? undefined : dialog} options={categoryOptions([...categories.values()]).filter(({ value }) => value === (dialog !== "new" && dialog.category_id) || free.some((item) => item.id === value))} onClose={() => setDialog(null)} onSaved={reload} />}
    {suggesting && data && <SuggestDialog book={data.book} budgets={data.budgets} categories={expense} onClose={() => setSuggesting(false)} onSaved={reload} />}
  </>;
}

function BudgetDialog({ initial, options, onClose, onSaved }: { initial?: Budget; options: SelectOption[]; onClose: () => void; onSaved: () => void }) {
  const { label, toInput, toStorage } = useCurrency(); const { busy, error, run } = useAction();
  const [category, setCategory] = useState(initial?.category_id ?? options[0]?.value ?? ""); const [limit, setLimit] = useState(initial ? toInput(initial.monthly_limit) : ""); const [rollover, setRollover] = useState(initial?.rollover ?? false);
  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      const monthly_limit = toStorage(limit, initial?.monthly_limit); if (!monthly_limit) throw new UserError("سقف ماهانه را وارد کن.");
      const values = { category_id: category, monthly_limit, rollover }; const table = createClient().from("budgets");
      must(initial ? await table.update(values).eq("id", initial.id) : await table.insert({ user_id: await currentUserId(), starts_on: today(), ...values }));
      onSaved(); onClose();
    });
  }
  const remove = () => void run(async () => { await removeWithUndo("بودجه حذف شد.", "budgets", [initial!.id]); onClose(); });
  return <Dialog title={initial ? "ویرایش بودجه" : "بودجهٔ تازه"} onClose={onClose}><form className="form" onSubmit={submit}>
    <Field label="دسته" wide><AppSelect value={category} onValueChange={setCategory} options={options} /></Field>
    <Field label={`سقف ماهانه (${label})`} wide><AppAmountInput value={limit} onValueChange={setLimit} required /></Field>
    <label className="check"><input type="checkbox" checked={rollover} onChange={(event) => setRollover(event.target.checked)} />باقی‌ماندهٔ هر ماه به ماه بعد اضافه شود</label>
    {error && <p className="message is-error" role="alert">{error}</p>}
    <footer className="form__footer">{initial && <DeleteButton undoable onDelete={remove} disabled={busy} label="حذف بودجه" />}<AppButton disabled={busy}>{busy ? "در حال ذخیره…" : "ذخیره"}</AppButton></footer>
  </form></Dialog>;
}

function spendingHistory({ months, categories: all }: Book, categories: Category[], budgets: Budget[], units: Units) {
  const keys = recentMonths(7, units.calendar).slice(0, -1).filter((key) => months.has(key)); const limits = new Map(budgets.map((item) => [item.category_id, item.monthly_limit]));
  const sums = keys.map((key) => new Map(sumByCategory(months.get(key)!, "expense", all).map((item) => [item.id, item.amount])));
  const lines = categories.filter((item) => sums.some((month) => month.has(item.id))).map((item) => `${item.name}${limits.has(item.id) ? ` (current budget ${plain(Number(limits.get(item.id)), units)})` : ""}: ${sums.map((month) => plain(month.get(item.id) ?? 0, units)).join(", ")}`);
  return lines.length ? [`Currency: ${units.label}`, `Months: ${keys.join(", ")}`, ...lines].join("\n") : "";
}
type Suggestion = { category: Category; amount: string; reason: string; use: boolean };
/** Nothing is saved until the user has seen, edited and accepted the amounts. */
function SuggestDialog({ book, budgets, categories, onClose, onSaved }: { book: Book; budgets: Budget[]; categories: Category[]; onClose: () => void; onSaved: () => void }) {
  const units = useUnits(); const config = useAiConfig(); const { toStorage } = useCurrency(); const { busy, error, run } = useAction(); const [items, setItems] = useState<Suggestion[] | null>(null);
  const [input] = useState(() => spendingHistory(book, categories, budgets, units));
  const ask = () => void run(async () => {
    const reply = parseBudgets(await askAi("budgets", PROMPTS.budgets(config!), input));
    const found = reply.flatMap(({ name, amount, reason }) => { const category = categories.find((item) => item.name === name); return category ? [{ category, amount, reason, use: true }] : []; });
    if (!found.length) throw new UserError("پاسخ مدل قابل خواندن نبود. دوباره امتحان کن یا مدل دیگری انتخاب کن."); setItems(found);
  });
  const change = (id: string, next: Partial<Suggestion>) => setItems((old) => old!.map((item) => item.category.id === id ? { ...item, ...next } : item));
  const apply = () => void run(async () => {
    const chosen = items!.filter((item) => item.use && Number(item.amount) > 0); if (!chosen.length) throw new UserError("حداقل یک مورد را انتخاب کن.");
    const user_id = await currentUserId(); const existing = new Map(budgets.map((item) => [item.category_id, item]));
    must(await createClient().from("budgets").upsert(chosen.map((item) => ({ user_id, category_id: item.category.id, monthly_limit: toStorage(item.amount), rollover: existing.get(item.category.id)?.rollover ?? false, starts_on: existing.get(item.category.id)?.starts_on ?? today() })), { onConflict: "user_id,category_id" }));
    onSaved(); onClose();
  });
  return <Dialog title="پیشنهاد بودجه" onClose={onClose}>
    {config === null ? <ConnectHint /> : !input ? <EmptyState icon="budget" title="هنوز سابقه‌ای نیست"><p>برای پیشنهاد دادن، حداقل هزینه‌های یک ماه کامل لازم است.</p></EmptyState> : <>
      {!items && !busy && <><p className="hint">فقط متن زیر برای سرویس خودت فرستاده می‌شود.</p><pre className="sent" dir="auto" tabIndex={0}>{input}</pre></>}
      {!items && busy && <Thinking label="در حال بررسی ماه‌های قبل…" />}
      {items && <div className="suggestions">{items.map((item) => <div key={item.category.id}><label className="check"><input type="checkbox" checked={item.use} onChange={(event) => change(item.category.id, { use: event.target.checked })} /><strong>{item.category.name}</strong></label><AppAmountInput aria-label={`سقف ${item.category.name} (${units.label})`} value={item.amount} disabled={!item.use} onValueChange={(amount) => change(item.category.id, { amount })} /><small>{item.reason}</small></div>)}</div>}
      {error && <p className="message is-error" role="alert">{error}</p>}
      <footer className="form__footer">{items ? <AppButton icon="check" disabled={busy} onClick={apply}>ثبت سقف‌ها</AppButton> : <AppButton icon="sparkle" disabled={busy || !config} onClick={ask}>پیشنهاد بده</AppButton>}</footer></>}
  </Dialog>;
}
