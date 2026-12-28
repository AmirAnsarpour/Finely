"use client";

import { FormEvent, useState } from "react";
import { DateField } from "@/components/app-date-picker";
import { useCurrency } from "@/components/currency-provider";
import { Badge, Card, Dialog, EmptyState, Loading, Money, PageHeader } from "@/components/panel";
import { AppAmountInput, AppButton, AppInput, AppSelect, DeleteButton, Field, Segmented } from "@/components/ui-controls";
import { clearCheque, isOpen, loadCheques, reopenCheque, saveCheque, titleOf, type Cheque } from "@/lib/cheques";
import { today } from "@/lib/dates";
import { UserError } from "@/lib/errors";
import { active, categoryOptions, perCalendar, readBook, type Book } from "@/lib/finance";
import { dataChanged, useAction, useQuery } from "@/lib/hooks";
import { dueState } from "@/lib/plans";
import { removeWithUndo } from "@/lib/undo";

const number = new Intl.NumberFormat("fa-IR");
const loadPage = perCalendar(async (calendar) => { const [cheques, book] = await Promise.all([loadCheques(), readBook(calendar)]); return { cheques, book }; });
const sum = (items: Cheque[]) => items.reduce((total, item) => total + Number(item.amount), 0);

export function ChequesWorkspace() {
  const { ready, calendar, formatDate } = useCurrency(); const { data, error, reload } = useQuery(loadPage[calendar]); const [dialog, setDialog] = useState<Cheque | "new" | null>(null); const [clearing, setClearing] = useState<Cheque | null>(null); const [more, setMore] = useState(false);
  const cheques = data?.cheques ?? []; const open = cheques.filter(isOpen); const done = cheques.filter((item) => !isOpen(item)).reverse(); const of = (direction: Cheque["direction"]) => open.filter((item) => item.direction === direction);
  const [next] = of("paid").filter((item) => item.status === "open");
  const row = (item: Cheque) => {
    const due = dueState(item.due_on); const state = item.status === "bounced" ? "برگشت خورده" : item.status === "cleared" ? `${item.direction === "paid" ? "پاس شد" : "نقد شد"} · ${formatDate(item.settled_on!)}` : `${formatDate(item.due_on)} · ${due.text}`;
    return <div className="row row--pending" key={item.id}><Badge icon={item.direction === "paid" ? "up" : "down"} color={item.direction === "paid" ? "var(--expense)" : "var(--positive)"} /><button type="button" className="row__text row__open" onClick={() => setDialog(item)}><strong>{titleOf(item)}</strong><small className={item.status === "bounced" || (item.status === "open" && due.state === "late") ? "is-negative" : item.status === "open" && due.state === "soon" ? "is-warning" : ""}>{[state, item.bank, item.number && `شمارهٔ ${item.number}`].filter(Boolean).join(" · ")}</small></button><b className={item.direction === "received" ? "is-positive" : ""}><Money amount={item.amount} /></b>
      {isOpen(item) && <span className="row__actions"><AppButton variant="soft" icon="check" aria-label={`${item.direction === "paid" ? "پاس شد" : "نقد شد"}: ${titleOf(item)}`} onClick={() => setClearing(item)}>{item.direction === "paid" ? "پاس شد" : "نقد شد"}</AppButton></span>}</div>;
  };
  return <>
    <PageHeader title="چک‌ها" description="چک‌هایی که داده‌ای و گرفته‌ای، به ترتیب سررسید">{(!data || data.cheques) && <AppButton icon="plus" disabled={!ready || !data} onClick={() => setDialog("new")}>چک تازه</AppButton>}</PageHeader>
    {!data || !ready ? <Loading shape="hero-list" error={error} retry={reload} /> : !data.cheques ? <Card><EmptyState icon="cheque" title="هنوز فعال نشده"><p>این بخش به به‌روزرسانی پایگاه داده نیاز دارد که هنوز اجرا نشده است.</p></EmptyState></Card> : !cheques.length ? <Card><EmptyState icon="cheque" title="چکی ثبت نشده"><p>چک‌هایی را که داده‌ای بنویس تا پولشان از عدد امروز کنار برود و روز سررسید غافلگیر نشوی.</p><AppButton icon="plus" onClick={() => setDialog("new")}>چک تازه</AppButton></EmptyState></Card> : <>
      <section className="hero-card"><div><span>باید پاس شود</span><strong><Money amount={sum(of("paid"))} /></strong>{next && <p>نزدیک‌ترین: <Money amount={next.amount} compact />، {dueState(next.due_on).text}</p>}</div><dl><div><dt>قرار است نقد شود</dt><dd><Money amount={sum(of("received").filter((item) => item.status === "open"))} compact /></dd></div></dl></section>
      {of("paid").length > 0 && <Card title="چک‌هایی که داده‌ای" className="card--list">{of("paid").map(row)}</Card>}
      {of("received").length > 0 && <Card title="چک‌هایی که گرفته‌ای" className="card--list">{of("received").map(row)}<p className="hint">تا نقد نشوند، در عدد امروز حساب نمی‌شوند.</p></Card>}
      {done.length > 0 && <Card title="تمام‌شده" className="card--list">{done.slice(0, more ? undefined : 5).map(row)}{done.length > 5 && !more && <div className="more"><AppButton variant="soft" onClick={() => setMore(true)}>همهٔ {number.format(done.length)} چک</AppButton></div>}</Card>}
    </>}
    {data && dialog && <ChequeDialog key={dialog === "new" ? "new" : dialog.id} book={data.book} initial={dialog === "new" ? undefined : dialog} onClose={() => setDialog(null)} />}
    {data && clearing && <ClearDialog key={clearing.id} book={data.book} cheque={clearing} onClose={() => setClearing(null)} />}
  </>;
}

function ChequeDialog({ book, initial, onClose }: { book: Book; initial?: Cheque; onClose: () => void }) {
  const { label, toInput, toStorage } = useCurrency(); const { busy, error, run } = useAction(); const [id] = useState(() => initial?.id ?? crypto.randomUUID()); const accounts = active(book.accounts).filter((item) => item.account_type === "bank" || item.id === initial?.account_id);
  const [direction, setDirection] = useState<Cheque["direction"]>(initial?.direction ?? "paid"); const [amount, setAmount] = useState(initial ? toInput(initial.amount) : ""); const [due, setDue] = useState(initial?.due_on ?? ""); const [party, setParty] = useState(initial?.party ?? ""); const [bank, setBank] = useState(initial?.bank ?? ""); const [serial, setSerial] = useState(initial?.number ?? ""); const [note, setNote] = useState(initial?.note ?? "");
  const [accountId, setAccountId] = useState(initial?.account_id ?? accounts[0]?.id ?? ""); const [category, setCategory] = useState(initial?.category_id ?? ""); const categories = active(book.categories).filter((item) => item.category_type === (direction === "paid" ? "expense" : "income")); const cleared = initial?.status === "cleared";
  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      const value = toStorage(amount, initial?.amount); if (!Number.isSafeInteger(value) || value <= 0) throw new UserError("مبلغ چک را وارد کن."); if (!due) throw new UserError("تاریخ سررسید را انتخاب کن.");
      await saveCheque(id, { direction, amount: value, due_on: due, party: party.trim(), bank: bank.trim(), number: serial.trim(), account_id: accountId || null, category_id: categories.find((item) => item.id === category)?.id ?? null, note: note.trim() }); dataChanged(); onClose();
    });
  }
  const change = (status: "open" | "bounced") => void run(async () => { await reopenCheque(initial!, status); dataChanged(); onClose(); });
  return <Dialog title={initial ? "ویرایش چک" : "چک تازه"} onClose={onClose}><form className="form" onSubmit={submit}>
    {cleared ? <p className="message" role="status">این چک تمام شده و تراکنشش ثبت است. برای عوض کردن مبلغ، اول برش گردان.</p> : <Segmented label="چه چکی؟" value={direction} onChange={(value) => { if (value !== direction) { setDirection(value); setCategory(""); } }} options={[["paid", "چکی که داده‌ام"], ["received", "چکی که گرفته‌ام"]]} />}
    {!cleared && <><Field label={`مبلغ (${label})`} wide><AppAmountInput className="input--hero" value={amount} onValueChange={setAmount} placeholder="۰" required autoFocus={!initial} /></Field>
      <DateField label="سررسید" value={due} onChange={setDue} /></>}
    <Field label={direction === "paid" ? "در وجه (اختیاری)" : "از طرف (اختیاری)"} wide={cleared}><AppInput value={party} maxLength={100} onChange={(event) => setParty(event.target.value)} /></Field>
    <Field label="بانک (اختیاری)"><AppInput value={bank} maxLength={60} onChange={(event) => setBank(event.target.value)} /></Field>
    <Field label="شمارهٔ چک (اختیاری)"><AppInput value={serial} maxLength={40} inputMode="numeric" onChange={(event) => setSerial(event.target.value)} /></Field>
    {!cleared && <><Field label={direction === "paid" ? "از کدام حساب" : "به کدام حساب"}><AppSelect value={accountId} onValueChange={setAccountId} options={accounts.map((item) => ({ value: item.id, label: item.name }))} placeholder={accounts.length ? undefined : "حساب بانکی نداری"} /></Field>
      <Field label="دسته"><AppSelect value={category} onValueChange={setCategory} options={categoryOptions(categories)} placeholder="بدون دسته" /></Field></>}
    <Field label="یادداشت (اختیاری)" wide><AppInput value={note} maxLength={1000} onChange={(event) => setNote(event.target.value)} /></Field>
    {!initial && <p className="hint field--wide">اگر این چک برای قسطی است که در «اقساط» نوشته‌ای، فقط یکی‌شان را ثبت کن تا دو بار کنار نرود.</p>}
    {error && <p className="message is-error" role="alert">{error}</p>}
    <footer className="form__footer">{initial && !cleared && <DeleteButton undoable disabled={busy} onDelete={() => void run(async () => { await removeWithUndo("چک حذف شد.", "cheques", [initial.id]); onClose(); })} />}{initial && <AppButton type="button" variant="ghost" disabled={busy} onClick={() => change(initial.status === "open" ? "bounced" : "open")}>{initial.status === "open" ? "برگشت خورد" : "برگردان به در انتظار"}</AppButton>}<AppButton disabled={busy}>{busy ? "در حال ذخیره…" : "ذخیره"}</AppButton></footer>
  </form></Dialog>;
}

function ClearDialog({ book, cheque, onClose }: { book: Book; cheque: Cheque; onClose: () => void }) {
  const { busy, error, run } = useAction(); const paid = cheque.direction === "paid"; const accounts = active(book.accounts); const categories = active(book.categories).filter((item) => item.category_type === (paid ? "expense" : "income")); const usable = <T extends { id: string }>(items: T[], id: string | null) => items.find((item) => item.id === id)?.id;
  const [accountId, setAccountId] = useState(usable(accounts, cheque.account_id) ?? accounts[0]?.id ?? ""); const [category, setCategory] = useState(usable(categories, cheque.category_id) ?? ""); const [date, setDate] = useState(cheque.due_on < today() ? cheque.due_on : today());
  function submit(event: FormEvent) { event.preventDefault(); void run(async () => { if (!accountId) throw new UserError("اول یک حساب بساز."); if (!date) throw new UserError("تاریخ را انتخاب کن."); await clearCheque(cheque, date, accountId, category || null); dataChanged(); onClose(); }); }
  return <Dialog title={paid ? "چک پاس شد" : "چک نقد شد"} onClose={onClose}><form className="form" onSubmit={submit}>
    <p className="pay__sum field--wide"><Money amount={cheque.amount} /></p>
    <Field label={paid ? "از کدام حساب رفت؟" : "به کدام حساب آمد؟"} wide><AppSelect value={accountId} onValueChange={setAccountId} options={accounts.map((item) => ({ value: item.id, label: item.name }))} /></Field>
    <DateField label="تاریخ" value={date} onChange={setDate} /><Field label="دسته"><AppSelect value={category} onValueChange={setCategory} options={categoryOptions(categories)} placeholder="بدون دسته" /></Field>
    {error && <p className="message is-error" role="alert">{error}</p>}
    <footer className="form__footer"><AppButton disabled={busy}>{busy ? "در حال ذخیره…" : "ثبت کن"}</AppButton></footer>
  </form></Dialog>;
}
