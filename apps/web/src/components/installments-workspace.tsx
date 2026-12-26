"use client";

import { FormEvent, useState } from "react";
import { DateField } from "@/components/app-date-picker";
import { useCurrency } from "@/components/currency-provider";
import { Card, Dialog, EmptyState, Loading, Money, PageHeader, Progress } from "@/components/panel";
import { AppAmountInput, AppButton, AppInput, DeleteButton, Field } from "@/components/ui-controls";
import { createClient } from "@/lib/supabase/client";
import { must, UserError } from "@/lib/errors";
import { currentUserId, fetchAll } from "@/lib/finance";
import { useAction, useQuery } from "@/lib/hooks";
import { addJalaliMonths, today } from "@/lib/dates";

type Payment = { installment_number: number; paid_on: string | null };
type Installment = { id: string; name: string; creditor: string | null; monthly_amount: number; total_installments: number; start_on: string; installment_payments: Payment[] };
const loadInstallments = () => { const db = createClient(); return fetchAll<Installment>((from, to) => db.from("installments").select("id,name,creditor,monthly_amount,total_installments,start_on,installment_payments(installment_number,paid_on)", { count: "exact" }).order("start_on").order("id").range(from, to)); };
const number = new Intl.NumberFormat("fa-IR");

/** The schedule is derived from the start date; the payments table only records what was actually paid. */
function progress(item: Installment) {
  const paid = item.installment_payments.filter((payment) => payment.paid_on).map((payment) => payment.installment_number);
  let next = 1; while (paid.includes(next)) next++;
  return { paid: paid.length, last: Math.max(0, ...paid), next: next <= item.total_installments ? { number: next, due: addJalaliMonths(item.start_on, next - 1) } : null };
}
function dueLabel(due: string) {
  const days = Math.round((Date.parse(due) - Date.parse(today())) / 86_400_000);
  return days < 0 ? { text: `${number.format(-days)} روز عقب‌افتاده`, late: true } : { text: days === 0 ? "امروز" : days === 1 ? "فردا" : `${number.format(days)} روز دیگر`, late: false };
}

export function InstallmentsWorkspace() {
  const { data, error, reload } = useQuery(loadInstallments); const { ready, formatDate } = useCurrency(); const { busy, error: payError, run } = useAction(); const [dialog, setDialog] = useState<Installment | "new" | null>(null);
  const items = (data ?? []).map((item) => ({ item, ...progress(item) })).sort((a, b) => (a.next?.due ?? "9").localeCompare(b.next?.due ?? "9"));
  const open = items.filter((entry) => entry.next);
  const pay = (item: Installment, next: { number: number; due: string }) => void run(async () => {
    must(await createClient().from("installment_payments").upsert({ user_id: await currentUserId(), installment_id: item.id, installment_number: next.number, due_on: next.due, amount: item.monthly_amount, paid_on: today() }, { onConflict: "installment_id,installment_number" }));
    reload();
  });
  return <>
    <PageHeader title="اقساط" description="سررسیدها را ببین و پرداخت‌ها را تیک بزن"><AppButton icon="plus" disabled={!ready} onClick={() => setDialog("new")}>قسط تازه</AppButton></PageHeader>
    {payError && <p className="message is-error" role="alert">{payError}</p>}
    {!data || !ready ? <Loading error={error} retry={reload} /> : !items.length ? <Card><EmptyState icon="calendar" title="قسطی ثبت نشده"><p>وام یا خرید قسطی‌ات را اضافه کن تا سررسید بعدی را اینجا ببینی.</p></EmptyState></Card> : <>
      <section className="hero-card"><div><span>جمع قسط ماهانهٔ جاری</span><strong><Money amount={open.reduce((sum, entry) => sum + Number(entry.item.monthly_amount), 0)} /></strong></div><dl><div><dt>کل بدهی باقی‌مانده</dt><dd><Money amount={open.reduce((sum, { item, paid }) => sum + item.monthly_amount * (item.total_installments - paid), 0)} compact /></dd></div></dl></section>
      <div className="tiles">{items.map(({ item, paid, next }) => { const due = next && dueLabel(next.due); return <article className="card tile" key={item.id}>
        <span className="tile__head"><strong>{item.name}</strong><small>{number.format(paid)} از {number.format(item.total_installments)}</small></span>
        <b><Money amount={item.monthly_amount} /></b>
        <Progress value={paid / item.total_installments * 100} />
        {next && due ? <small className={due.late ? "is-negative" : ""}>قسط {number.format(next.number)}: {formatDate(next.due)} · {due.text}</small> : <small className="is-positive">همهٔ قسط‌ها پرداخت شده</small>}
        <span className="tile__actions">{next && <AppButton variant="soft" icon="check" disabled={busy} onClick={() => pay(item, next)}>پرداخت شد</AppButton>}<AppButton variant="ghost" onClick={() => setDialog(item)}>ویرایش</AppButton></span>
      </article>; })}</div></>}
    {dialog && <InstallmentDialog key={dialog === "new" ? "new" : dialog.id} initial={dialog === "new" ? undefined : dialog} onClose={() => setDialog(null)} onSaved={reload} />}
  </>;
}

function InstallmentDialog({ initial, onClose, onSaved }: { initial?: Installment; onClose: () => void; onSaved: () => void }) {
  const { label, toInput, toStorage } = useCurrency(); const { busy, error, run } = useAction(); const last = initial ? progress(initial).last : 0;
  const [name, setName] = useState(initial?.name ?? ""); const [creditor, setCreditor] = useState(initial?.creditor ?? ""); const [amount, setAmount] = useState(initial ? toInput(initial.monthly_amount) : ""); const [count, setCount] = useState(String(initial?.total_installments ?? 12)); const [start, setStart] = useState(initial?.start_on ?? today());
  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      const monthly_amount = toStorage(amount, initial?.monthly_amount); const total = Number(count);
      if (!name.trim() || !monthly_amount || !start) throw new UserError("نام، مبلغ و اولین سررسید را وارد کن.");
      if (total < 1 || total > 600) throw new UserError("تعداد قسط باید بین ۱ تا ۶۰۰ باشد.");
      if (total < last) throw new UserError(`قسط ${number.format(last)} پرداخت شده؛ تعداد نمی‌تواند کمتر از آن باشد.`);
      const values = { name: name.trim(), creditor: creditor.trim() || null, monthly_amount, total_installments: total, total_amount: monthly_amount * total, start_on: start }; const table = createClient().from("installments");
      must(initial ? await table.update(values).eq("id", initial.id) : await table.insert({ user_id: await currentUserId(), ...values }));
      onSaved(); onClose();
    });
  }
  const undo = () => void run(async () => { must(await createClient().from("installment_payments").update({ paid_on: null }).eq("installment_id", initial!.id).eq("installment_number", last)); onSaved(); onClose(); });
  const remove = () => void run(async () => { must(await createClient().from("installments").delete().eq("id", initial!.id)); onSaved(); onClose(); });
  return <Dialog title={initial ? "ویرایش قسط" : "قسط تازه"} onClose={onClose}><form className="form" onSubmit={submit}>
    <Field label="نام"><AppInput value={name} maxLength={100} required autoFocus={!initial} placeholder="مثلاً وام خودرو" onChange={(event) => setName(event.target.value)} /></Field>
    <Field label="طلبکار (اختیاری)"><AppInput value={creditor} onChange={(event) => setCreditor(event.target.value)} /></Field>
    <Field label={`مبلغ هر قسط (${label})`}><AppAmountInput value={amount} onValueChange={setAmount} required /></Field>
    <Field label="تعداد قسط"><AppAmountInput value={count} onValueChange={setCount} required /></Field>
    <DateField label="اولین سررسید" wide value={start} onChange={setStart} />
    {last > 0 && <div className="field--wide"><AppButton type="button" variant="ghost" disabled={busy} onClick={undo}>لغو پرداخت قسط {number.format(last)}</AppButton></div>}
    {error && <p className="message is-error" role="alert">{error}</p>}
    <footer className="form__footer">{initial && <DeleteButton onDelete={remove} disabled={busy} label="حذف قسط" />}<AppButton disabled={busy}>{busy ? "در حال ذخیره…" : "ذخیره"}</AppButton></footer>
  </form></Dialog>;
}
