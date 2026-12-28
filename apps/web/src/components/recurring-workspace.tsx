"use client";

import { FormEvent, useState } from "react";
import { DateField } from "@/components/app-date-picker";
import { useCurrency } from "@/components/currency-provider";
import { Badge, Card, Dialog, EmptyState, Loading, Money, PageHeader, TransactionRow } from "@/components/panel";
import { TransactionDialog } from "@/components/transaction-dialog";
import { describe } from "@/components/transactions-workspace";
import { AppAmountInput, AppButton, AppInput, AppSelect, DeleteButton, Field, Segmented, TagInput } from "@/components/ui-controls";
import { shiftDay, today } from "@/lib/dates";
import { must, UserError } from "@/lib/errors";
import { byId, categoryOptions, perCalendar, readBook, type Book, type TransactionType } from "@/lib/finance";
import { dataChanged, useAction, useQuery } from "@/lib/hooks";
import { knownTags } from "@/lib/insights";
import { dueState } from "@/lib/plans";
import { dueDates, FREQUENCIES, isOver, loadRecurring, MAX_PAST, moveOn, nextAfter, pendingOf, perMonth, recordDue, saveRule, TOO_OLD, type Frequency, type Pending, type Recurring } from "@/lib/recurring";
import { removeWithUndo } from "@/lib/undo";
import { createClient } from "@/lib/supabase/client";

const number = new Intl.NumberFormat("fa-IR");
const loadPage = perCalendar(async (calendar) => { const [rules, book] = await Promise.all([loadRecurring(), readBook(calendar)]); return { rules, book }; });
const looks = (rule: Recurring, book: Book) => describe({ ...rule, occurred_on: rule.next_on }, byId(book.accounts), byId(book.categories));

export function RecurringWorkspace() {
  const { ready, formatDate, calendar } = useCurrency(); const { data, error, reload } = useQuery(loadPage[calendar]); const [dialog, setDialog] = useState<Recurring | "new" | null>(null);
  const rules = data?.rules ?? []; const running = rules.filter((rule) => !rule.paused && !isOver(rule)); const resting = rules.filter((rule) => !running.includes(rule));
  const sum = (type: TransactionType) => running.filter((rule) => rule.transaction_type === type).reduce((total, rule) => total + perMonth(rule), 0);
  const row = (rule: Recurring) => { const { title, color, icon } = looks(rule, data!.book); return <TransactionRow key={rule.id} row={{ ...rule, occurred_on: rule.next_on }} title={title} color={color} icon={icon} onClick={() => setDialog(rule)} detail={[FREQUENCIES[rule.frequency], rule.paused ? "متوقف" : isOver(rule) ? "تمام شده" : `${formatDate(rule.next_on)} (${dueState(rule.next_on).text})`].join(" · ")} />; };
  return <>
    <PageHeader title="تکرارشونده‌ها" description="اجاره، حقوق و اشتراک‌ها سر وقتشان ثبت می‌شوند">{(!data || data.rules) && <AppButton icon="plus" disabled={!ready || !data} onClick={() => setDialog("new")}>مورد تازه</AppButton>}</PageHeader>
    {!data || !ready ? <Loading shape="hero-list" error={error} retry={reload} /> : !data.rules ? <Card><EmptyState icon="repeat" title="هنوز فعال نشده"><p>این بخش به به‌روزرسانی پایگاه داده نیاز دارد که هنوز اجرا نشده است.</p></EmptyState></Card> : !rules.length ? <Card><EmptyState icon="repeat" title="چیزی تکرار نمی‌شود"><p>اجاره، حقوق یا اشتراکت را یک بار اضافه کن تا هر دوره خودش ثبت شود.</p><AppButton icon="plus" onClick={() => setDialog("new")}>مورد تازه</AppButton></EmptyState></Card> : <>
      <section className="hero-card"><div><span>هزینهٔ ثابت ماهانه (تقریبی)</span><strong><Money amount={sum("expense")} /></strong></div><dl><div><dt>درآمد ثابت ماهانه</dt><dd><Money amount={sum("income")} compact /></dd></div></dl></section>
      <PendingCard book={data.book} rules={rules} />
      {running.length > 0 && <Card title="فعال" className="card--list">{running.map(row)}</Card>}
      {resting.length > 0 && <Card title="متوقف و تمام‌شده" className="card--list">{resting.map(row)}</Card>}
    </>}
    {data && dialog && <RuleDialog key={dialog === "new" ? "new" : dialog.id} book={data.book} initial={dialog === "new" ? undefined : dialog} onClose={() => setDialog(null)} />}
  </>;
}

/** Occurrences that wait for the user, on the overview and on the page itself. */
export function PendingCard({ book, rules }: { book: Book; rules: Recurring[] }) {
  const { formatDate } = useCurrency(); const { busy, error, run } = useAction(); const [open, setOpen] = useState<Pending | null>(null); const items = pendingOf(rules, book.accounts);
  if (!items.length && !open) return null;
  const skip = ({ rule, date }: Pending) => void run(async () => { await moveOn(rule, date); dataChanged(); });
  return <Card title="منتظر تأیید تو" className="card--list">
    {error && <p className="message is-error" role="alert">{error}</p>}
    {items.map((item) => { const { title, color, icon } = looks(item.rule, book); return <div className="row row--pending" key={item.rule.id}><Badge icon={icon} color={color} /><span className="row__text"><strong>{title}</strong><small>{formatDate(item.date)}{item.rule.auto ? " · حسابش دیگر فعال نیست" : ""}{item.count > 1 ? ` · ${number.format(item.count)} نوبت مانده` : ""}</small></span><b><Money amount={item.rule.amount} /></b><span className="row__actions"><AppButton variant="soft" disabled={busy} aria-label={`ثبت ${title}`} onClick={() => setOpen(item)}>ثبت</AppButton><AppButton variant="ghost" disabled={busy} aria-label={`رد کردن ${title}`} onClick={() => skip(item)}>رد کن</AppButton></span></div>; })}
    {open && <TransactionDialog key={`${open.rule.id}/${open.date}`} book={book} pending={open} onClose={() => setOpen(null)} onSaved={dataChanged} />}
  </Card>;
}

const TYPES = [["expense", "هزینه"], ["income", "درآمد"], ["transfer", "انتقال"]] as const;
function RuleDialog({ book, initial, onClose }: { book: Book; initial?: Recurring; onClose: () => void }) {
  const { calendar, label, toInput, toStorage } = useCurrency(); const { busy, error, run } = useAction(); const [id] = useState(() => initial?.id ?? crypto.randomUUID());
  // Only what can still be used is offered, so a rule whose account was archived asks for a new one.
  const accounts = book.accounts.filter((item) => !item.archived_at); const categoriesOf = (kind: TransactionType) => book.categories.filter((item) => item.category_type === kind && !item.archived_at);
  const [type, setType] = useState<TransactionType>(initial?.transaction_type ?? "expense"); const [amount, setAmount] = useState(initial ? toInput(initial.amount) : ""); const [note, setNote] = useState(initial?.note ?? ""); const [tags, setTags] = useState(initial?.tags ?? []);
  const [accountId, setAccountId] = useState(initial ? initial.account_id ?? "" : accounts[0]?.id ?? ""); const [toAccountId, setToAccountId] = useState(initial?.to_account_id ?? ""); const [categoryId, setCategoryId] = useState(initial ? initial.category_id ?? "" : categoriesOf("expense")[0]?.id ?? "");
  const [frequency, setFrequency] = useState<Frequency>(initial?.frequency ?? "monthly"); const [date, setDate] = useState(initial?.next_on ?? today()); const [end, setEnd] = useState(initial?.end_on ?? ""); const [auto, setAuto] = useState(initial?.auto ?? true);
  const categories = categoriesOf(type); const targets = accounts.filter((item) => item.id !== accountId); const pick = (list: { id: string }[], value: string) => list.some((item) => item.id === value) ? value : "";
  // A new date or rhythm starts a new count. Otherwise the old start stays, so a rule on the 31st keeps its day after a short month.
  const moved = !initial || date !== initial.next_on || frequency !== initial.frequency; const schedule = moved ? { frequency, calendar_type: calendar, start_on: date } : { frequency, calendar_type: initial.calendar_type, start_on: initial.start_on };
  const past = date ? dueDates({ ...schedule, next_on: date, end_on: end || null, paused: initial?.paused ?? false }, MAX_PAST + 1).length : 0;

  const save = async () => {
    const value = toStorage(amount, initial?.amount); const transfer = type === "transfer";
    if (!Number.isSafeInteger(value) || value <= 0) throw new UserError("مبلغ را وارد کن.");
    if (!pick(accounts, accountId)) throw new UserError("حساب را انتخاب کن.");
    if (transfer && !pick(targets, toAccountId)) throw new UserError("برای انتقال، یک حساب مقصد متفاوت انتخاب کن.");
    if (!date) throw new UserError("تاریخ نوبت بعدی را انتخاب کن.");
    if (end && end < date) throw new UserError("تاریخ پایان باید بعد از نوبت بعدی باشد.");
    if (past > MAX_PAST) throw new UserError(TOO_OLD);
    await saveRule({ id, transaction_type: type, amount: value, account_id: accountId, to_account_id: transfer ? toAccountId : null, category_id: transfer ? null : pick(categories, categoryId) || null, note: note.trim(), tags, ...schedule, next_on: date, end_on: end || null, auto, paused: initial?.paused ?? false });
    await recordDue(); dataChanged(); onClose();
  };
  function submit(event: FormEvent) { event.preventDefault(); void run(save); }
  // What came due during a pause was not wanted, so a resumed rule goes on from today.
  const toggle = () => void run(async () => {
    const next_on = initial!.paused && initial!.next_on < today() ? nextAfter(initial!, shiftDay(today(), -1)) : initial!.next_on;
    must(await createClient().from("recurring_transactions").update({ paused: !initial!.paused, next_on }).eq("id", initial!.id)); await recordDue(); dataChanged(); onClose();
  });
  const remove = () => void run(async () => { await removeWithUndo("مورد تکرارشونده حذف شد. تراکنش‌های ثبت‌شده‌اش می‌مانند.", "recurring_transactions", [initial!.id], [{ table: "transactions", column: "recurring_id", relink: true }]); onClose(); });

  return <Dialog title={initial ? "ویرایش تکرارشونده" : "تکرارشوندهٔ تازه"} onClose={onClose}><form className="form" onSubmit={submit}>
    <Segmented label="نوع" value={type} onChange={(next) => { if (next !== type) { setType(next); setCategoryId(categoriesOf(next)[0]?.id ?? ""); } }} options={TYPES} />
    <Field label={`مبلغ هر نوبت (${label})`} wide><AppAmountInput className="input--hero" value={amount} onValueChange={setAmount} placeholder="۰" required autoFocus={!initial} /></Field>
    <Field label="عنوان" wide><AppInput value={note} maxLength={1000} placeholder="مثلاً اجارهٔ خانه" onChange={(event) => setNote(event.target.value)} /></Field>
    <Field label={type === "transfer" ? "از حساب" : "حساب"}><AppSelect value={pick(accounts, accountId)} onValueChange={setAccountId} options={accounts.map((item) => ({ value: item.id, label: item.name }))} placeholder={accounts.length ? undefined : "اول یک حساب بساز"} /></Field>
    {type === "transfer"
      ? <Field label="به حساب"><AppSelect value={pick(targets, toAccountId)} onValueChange={setToAccountId} options={targets.map((item) => ({ value: item.id, label: item.name }))} placeholder={targets.length ? undefined : "حساب دیگری نداری"} /></Field>
      : <Field label="دسته"><AppSelect value={pick(categories, categoryId)} onValueChange={setCategoryId} options={categoryOptions(categories)} placeholder="بدون دسته" /></Field>}
    <Field label="تکرار"><AppSelect value={frequency} onValueChange={(value) => setFrequency(value as Frequency)} options={Object.entries(FREQUENCIES).map(([value, text]) => ({ value, label: text }))} /></Field>
    <DateField label={initial ? "نوبت بعدی" : "اولین نوبت"} value={date} onChange={setDate} />
    <DateField label="پایان (اختیاری)" optional wide value={end} onChange={setEnd} />
    <div className="field field--wide"><span>سر موعد</span><Segmented label="سر موعد" value={auto ? "auto" : "ask"} onChange={(value) => setAuto(value === "auto")} options={[["auto", "خودش ثبت شود"], ["ask", "اول از من بپرس"]]} /></div>
    <p className="hint field--wide">{past > 0 && past <= MAX_PAST ? auto ? `${number.format(past)} نوبت تا امروز همین حالا ثبت می‌شود.` : `${number.format(past)} نوبت تا امروز منتظر تأییدت می‌ماند.` : auto ? "وقتی Finely را باز کنی، نوبت‌های رسیده با تاریخ خودشان ثبت می‌شوند." : "برای چیزهایی که مبلغشان عوض می‌شود، مثل قبض."}</p>
    <div className="field field--wide"><span>برچسب‌ها (اختیاری)</span><TagInput value={tags} onChange={setTags} known={knownTags(book)} /></div>
    {error && <p className="message is-error" role="alert">{error}</p>}
    <footer className="form__footer">{initial && <DeleteButton undoable onDelete={remove} disabled={busy} />}{initial && !isOver(initial) && <AppButton type="button" variant="ghost" disabled={busy} onClick={toggle}>{initial.paused ? "ادامه بده" : "توقف موقت"}</AppButton>}<AppButton disabled={busy}>{busy ? "در حال ذخیره…" : "ذخیره"}</AppButton></footer>
  </form></Dialog>;
}
