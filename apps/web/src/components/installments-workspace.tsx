"use client";

import { FormEvent, useEffect, useState, type ReactNode } from "react";
import { DateField } from "@/components/app-date-picker";
import { AskAiButton } from "@/components/ai-parts";
import { Stamp } from "@/components/cheque-paper";
import { useCurrency } from "@/components/currency-provider";
import { Badge, Card, Dialog, EmptyState, Loading, Money, PageHeader, Progress } from "@/components/panel";
import { ReminderDialog } from "@/components/reminder-dialog";
import { AppAmountInput, AppButton, AppColorPicker, AppInput, AppSelect, DeleteButton, Field } from "@/components/ui-controls";
import { createClient } from "@/lib/supabase/client";
import { must, UserError } from "@/lib/errors";
import { INSTALLMENT_TAG } from "@/lib/daily";
import { active, categoryOptions, currentUserId, perCalendar, readBook, swatch, type Book } from "@/lib/finance";
import { stableId } from "@/lib/ids";
import { dueDate, dueState, loadInstallments, progress, type Installment } from "@/lib/plans";
import { iconFor } from "@/lib/category-icon";
import { removeWithUndo } from "@/lib/undo";
import { useAction, useQuery } from "@/lib/hooks";
import { today } from "@/lib/dates";

const number = new Intl.NumberFormat("fa-IR");

const PRESETS = [3, 6, 12, 18, 24, 36];
const loadPage = perCalendar(async (calendar) => { const [items, book] = await Promise.all([loadInstallments(), readBook(calendar)]); return { items, book }; });

export function InstallmentsWorkspace() {
  const { ready, formatDate, calendar } = useCurrency(); const { data: page, error, reload } = useQuery(loadPage[calendar]); const data = page?.items; const [scheduleId, setSchedule] = useState<string | null>(null); const { busy, error: payError, run } = useAction(); const [dialog, setDialog] = useState<Installment | "new" | null>(null); const [reminding, setReminding] = useState(false);
  const items = (data ?? []).map((item) => ({ item, ...progress(item) })).sort((a, b) => (a.next?.due ?? "9").localeCompare(b.next?.due ?? "9"));
  const open = items.filter((entry) => entry.next);
  const schedule = data?.find((item) => item.id === scheduleId);
  const [paying, setPaying] = useState<{ item: Installment; number: number; due: string } | null>(null);
  const [torn, setTorn] = useState<{ id: string; number: number } | null>(null); // the leaf that is on its way out
  useEffect(() => { if (!torn) return; const timer = setTimeout(() => setTorn(null), 1500); return () => clearTimeout(timer); }, [torn]);
  const pay = (item: Installment, next: { number: number; due: string }) => setPaying({ item, number: next.number, due: next.due });
  const settle = ({ item, number: index, due }: NonNullable<typeof paying>, account_id: string, category_id: string) => void run(async () => {
    const user_id = await currentUserId(); must(await createClient().from("installment_payments").upsert({ user_id, installment_id: item.id, installment_number: index, due_on: due, amount: item.monthly_amount, paid_on: today() }, { onConflict: "installment_id,installment_number" }));
    if (account_id) must(await createClient().from("transactions").upsert({ id: await stableId(`${item.id}/${index}`), user_id, transaction_type: "expense", amount: item.monthly_amount, occurred_on: today(), account_id, category_id: category_id || null, note: `قسط ${number.format(index)} ${item.name}`, tags: [INSTALLMENT_TAG] }, { onConflict: "id" }));
    setPaying(null); setTorn({ id: item.id, number: index }); reload();
  });
  const undo = (item: Installment, number: number) => void run(async () => { must(await createClient().from("installment_payments").update({ paid_on: null }).eq("installment_id", item.id).eq("installment_number", number)); must(await createClient().from("transactions").delete().eq("id", await stableId(`${item.id}/${number}`))); reload(); });
  return <>
    <PageHeader title="اقساط" description="سررسیدها را ببین و پرداخت‌ها را تیک بزن">{open.length > 0 && ready && <AskAiButton label="ترتیب تسویه" question={{ task: "debts", title: "ترتیب تسویهٔ بدهی‌ها", sends: "مبلغ، تعداد و سررسید قسط‌های بازت بدون اسمشان، و جمع درآمد و هزینهٔ چهار ماه اخیر." }} />}{open.length > 0 && ready && <AppButton variant="soft" icon="bell" onClick={() => setReminding(true)}>یادآور</AppButton>}<AppButton icon="plus" disabled={!ready} onClick={() => setDialog("new")}>قسط تازه</AppButton></PageHeader>
    {payError && <p className="message is-error" role="alert">{payError}</p>}
    {!data || !ready ? <Loading shape="hero-tiles" error={error} retry={reload} /> : !items.length ? <Card><EmptyState icon="calendar" title="قسطی ثبت نشده"><p>وام یا خرید قسطی‌ات را اضافه کن تا سررسید بعدی را اینجا ببینی.</p></EmptyState></Card> : <>
      <section className="hero-card"><div><span>جمع قسط ماهانهٔ جاری</span><strong><Money amount={open.reduce((sum, entry) => sum + Number(entry.item.monthly_amount), 0)} /></strong></div><dl><div><dt>کل بدهی باقی‌مانده</dt><dd><Money amount={open.reduce((sum, { left }) => sum + left, 0)} compact /></dd></div></dl></section>
      <div className="tiles">{items.map(({ item, paid, next }) => { const due = next && dueState(next.due); return <article className="card tile booklet" style={{ "--tint": swatch(item.color) } as React.CSSProperties} key={item.id}>
        <span className="tile__head"><Badge icon={iconFor(item.name, "calendar")} color={swatch(item.color)} /><strong>{item.name}</strong><small>{number.format(paid)} از {number.format(item.total_installments)}</small></span>
        <div className={`booklet__pages${next ? next.number === item.total_installments ? " is-last" : "" : " is-done"}`}>
          <Leaf amount={item.monthly_amount} stamp={next ? undefined : "تسویه شد"}>{next && due ? <span className={due.state === "late" ? "is-negative" : due.state === "soon" ? "is-warning" : ""}>قسط {number.format(next.number)}: {formatDate(next.due)} · {due.text}</span> : <span>همهٔ قسط‌ها پرداخت شده</span>}</Leaf>
          {torn?.id === item.id && <Leaf key={torn.number} torn amount={item.monthly_amount} stamp="پرداخت شد">قسط {number.format(torn.number)}</Leaf>}
        </div>
        {item.total_installments <= 36 ? <span className="booklet__stubs" role="img" aria-label={`${number.format(paid)} قسط از ${number.format(item.total_installments)} پرداخت شده`}>{Array.from({ length: item.total_installments }, (_, index) => <i key={index} className={item.installment_payments.some((row) => row.paid_on && row.installment_number === index + 1) ? "is-paid" : index + 1 === next?.number ? "is-next" : ""} />)}</span> : <Progress value={paid / item.total_installments * 100} color={swatch(item.color)} />}
        {item.note && <small className="tile__note">{item.note}</small>}
        <span className="tile__actions">{next && <AppButton variant="soft" icon="check" disabled={busy} onClick={() => pay(item, next)}>پرداخت شد</AppButton>}<AppButton variant="ghost" onClick={() => setSchedule(item.id)}>همهٔ قسط‌ها</AppButton><AppButton variant="ghost" onClick={() => setDialog(item)}>ویرایش</AppButton></span>
      </article>; })}</div></>}
    {dialog && <InstallmentDialog key={dialog === "new" ? "new" : dialog.id} initial={dialog === "new" ? undefined : dialog} onClose={() => setDialog(null)} onSaved={reload} />}
    {paying && page && <PayDialog key={`${paying.item.id}/${paying.number}`} book={page.book} paying={paying} busy={busy} error={payError} onPay={(account, category) => settle(paying, account, category)} onClose={() => setPaying(null)} />}
    {reminding && data && <ReminderDialog items={data} onClose={() => setReminding(false)} />}
    {schedule && <ScheduleDialog item={schedule} busy={busy} error={payError} onPay={(number) => pay(schedule, { number, due: dueDate(schedule, number) })} onUndo={(number) => undo(schedule, number)} onClose={() => setSchedule(null)} />}
  </>;
}

/** One page of the booklet. Paying stamps it and tears it off. */
function Leaf({ amount, stamp, torn, children }: { amount: number; stamp?: string; torn?: boolean; children: ReactNode }) { return <div className={`leaf${torn ? " is-torn" : ""}`} aria-hidden={torn}><small>{children}</small><b><Money amount={amount} /></b>{stamp && <Stamp text={stamp} tone="good" fresh={torn} />}</div>; }

const payKey = "finely.pay";
/** Paying takes money out of an account, so the balance stays true. The last choice is offered again. */
function PayDialog({ book, paying, busy, error, onPay, onClose }: { book: Book; paying: { item: Installment; number: number }; busy: boolean; error: string; onPay: (account: string, category: string) => void; onClose: () => void }) {
  const accounts = active(book.accounts); const categories = active(book.categories).filter((item) => item.category_type === "expense");
  const [last] = useState<{ account?: string; category?: string }>(() => { try { return JSON.parse(localStorage.getItem(payKey) ?? "{}"); } catch { return {}; } });
  const [account, setAccount] = useState(last.account === "none" || accounts.some((item) => item.id === last.account) ? last.account! : accounts[0]?.id ?? "none"); const [category, setCategory] = useState(categories.some((item) => item.id === last.category) ? last.category! : "none"); const from = account === "none" ? "" : account;
  const save = () => { try { localStorage.setItem(payKey, JSON.stringify({ account, category })); } catch { /* storage unavailable */ } onPay(from, category === "none" ? "" : category); };
  return <Dialog title={`قسط ${number.format(paying.number)} «${paying.item.name}»`} onClose={onClose}><form className="form" onSubmit={(event) => { event.preventDefault(); save(); }}>
    <p className="field--wide pay__sum"><Money amount={paying.item.monthly_amount} /></p>
    <Field label="از کدام حساب؟" wide={!from}><AppSelect value={account} onValueChange={setAccount} options={[...accounts.map((item) => ({ value: item.id, label: item.name })), { value: "none", label: "هیچ‌کدام؛ خودم جدا ثبتش کرده‌ام" }]} /></Field>
    {from && <Field label="دسته"><AppSelect value={category} onValueChange={setCategory} options={[{ value: "none", label: "بدون دسته" }, ...categoryOptions(categories)]} /></Field>}
    {error && <p className="message is-error" role="alert">{error}</p>}
    <footer className="form__footer"><AppButton icon="check" disabled={busy}>{busy ? "در حال ذخیره…" : "پرداخت شد"}</AppButton></footer>
  </form></Dialog>;
}

function ScheduleDialog({ item, busy, error, onPay, onUndo, onClose }: { item: Installment; busy: boolean; error: string; onPay: (number: number) => void; onUndo: (number: number) => void; onClose: () => void }) {
  const { formatDate } = useCurrency(); const paid = new Map(item.installment_payments.filter((row) => row.paid_on).map((row) => [row.installment_number, row.paid_on!])); const { left } = progress(item);
  return <Dialog title={`قسط‌های «${item.name}»`} onClose={onClose}>
    <p className="hint">{number.format(paid.size)} از {number.format(item.total_installments)} پرداخت شده · <Money amount={left} /> مانده</p>
    {error && <p className="message is-error" role="alert">{error}</p>}
    <div className="history history--tall">{Array.from({ length: item.total_installments }, (_, index) => { const due = dueDate(item, index + 1); const on = paid.get(index + 1); const state = dueState(due); return <div className="row row--slim" key={index}>
      <span className="row__text"><strong>قسط {number.format(index + 1)}</strong><small className={on ? "is-positive" : state.state === "late" ? "is-negative" : state.state === "soon" ? "is-warning" : ""}>{on ? `پرداخت شده در ${formatDate(on)}` : `${formatDate(due)}${state.state === "later" ? "" : ` · ${state.text}`}`}</small></span>
      <AppButton variant={on ? "ghost" : "soft"} disabled={busy} aria-label={`${on ? "لغو پرداخت" : "پرداخت"} قسط ${number.format(index + 1)}`} onClick={() => on ? onUndo(index + 1) : onPay(index + 1)}>{on ? "لغو" : "پرداخت شد"}</AppButton>
    </div>; })}</div>
  </Dialog>;
}

function InstallmentDialog({ initial, onClose, onSaved }: { initial?: Installment; onClose: () => void; onSaved: () => void }) {
  const { label, toInput, toStorage } = useCurrency(); const { busy, error, run } = useAction(); const last = initial ? progress(initial).last : 0;
  const [name, setName] = useState(initial?.name ?? ""); const [creditor, setCreditor] = useState(initial?.creditor ?? ""); const [amount, setAmount] = useState(initial ? toInput(initial.monthly_amount) : ""); const [count, setCount] = useState(String(initial?.total_installments ?? 12)); const [start, setStart] = useState(initial?.start_on ?? today()); const [color, setColor] = useState(initial ? swatch(initial.color) : "#257de0"); const [note, setNote] = useState(initial?.note ?? "");
  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      const monthly_amount = toStorage(amount, initial?.monthly_amount); const total = Number(count);
      if (!name.trim() || !monthly_amount || !start) throw new UserError("نام، مبلغ و اولین سررسید را وارد کن.");
      if (total < 1 || total > 600) throw new UserError("تعداد قسط باید بین ۱ تا ۶۰۰ باشد.");
      if (total < last) throw new UserError(`قسط ${number.format(last)} پرداخت شده؛ تعداد نمی‌تواند کمتر از آن باشد.`);
      const values = { name: name.trim(), creditor: creditor.trim() || null, monthly_amount, total_installments: total, total_amount: monthly_amount * total, start_on: start, color, note: note.trim() }; const table = createClient().from("installments");
      must(initial ? await table.update(values).eq("id", initial.id) : await table.insert({ user_id: await currentUserId(), ...values }));
      onSaved(); onClose();
    });
  }
  const undo = () => void run(async () => { must(await createClient().from("installment_payments").update({ paid_on: null }).eq("installment_id", initial!.id).eq("installment_number", last)); must(await createClient().from("transactions").delete().eq("id", await stableId(`${initial!.id}/${last}`))); onSaved(); onClose(); });
  const remove = () => void run(async () => { await removeWithUndo("قسط حذف شد.", "installments", [initial!.id], [{ table: "installment_payments", column: "installment_id" }]); onClose(); });
  return <Dialog title={initial ? "ویرایش قسط" : "قسط تازه"} onClose={onClose}><form className="form" onSubmit={submit}>
    <Field label="نام"><AppInput value={name} maxLength={100} required autoFocus={!initial} placeholder="مثلاً وام خودرو" onChange={(event) => setName(event.target.value)} /></Field>
    <Field label="طلبکار (اختیاری)"><AppInput value={creditor} onChange={(event) => setCreditor(event.target.value)} /></Field>
    <Field label={`مبلغ هر قسط (${label})`}><AppAmountInput value={amount} onValueChange={setAmount} required /></Field>
    <Field label="تعداد قسط"><AppAmountInput value={count} onValueChange={setCount} required /></Field>
    <div className="presets field--wide" role="group" aria-label="تعداد قسط آماده">{PRESETS.map((value) => <button type="button" className="chip" key={value} aria-pressed={count === String(value)} onClick={() => setCount(String(value))}>{number.format(value)} ماه</button>)}</div>
    {Number(amount) > 0 && Number(count) > 0 && <p className="hint field--wide">جمع کل: <Money amount={toStorage(amount, initial?.monthly_amount) * Number(count)} /></p>}
    <DateField label="اولین سررسید" wide value={start} onChange={setStart} />
    <Field label="یادداشت (اختیاری)" wide><AppInput value={note} maxLength={1000} onChange={(event) => setNote(event.target.value)} /></Field>
    <div className="field field--wide"><span>رنگ</span><AppColorPicker value={color} onValueChange={setColor} /></div>
    {last > 0 && <div className="field--wide"><AppButton type="button" variant="ghost" disabled={busy} onClick={undo}>لغو پرداخت قسط {number.format(last)}</AppButton></div>}
    {error && <p className="message is-error" role="alert">{error}</p>}
    <footer className="form__footer">{initial && <DeleteButton undoable onDelete={remove} disabled={busy} label="حذف قسط" />}<AppButton disabled={busy}>{busy ? "در حال ذخیره…" : "ذخیره"}</AppButton></footer>
  </form></Dialog>;
}
