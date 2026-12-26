"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { DateField } from "@/components/app-date-picker";
import { useCurrency } from "@/components/currency-provider";
import { Dialog, EmptyState } from "@/components/panel";
import { AppAmountInput, AppButton, AppInput, AppSelect, DeleteButton, Field, Segmented } from "@/components/ui-controls";
import { createClient } from "@/lib/supabase/client";
import { must, UserError } from "@/lib/errors";
import { active, currentUserId, seedDefaults, TRANSACTION_TYPES, type Ledger, type Transaction, type TransactionType } from "@/lib/finance";
import { useAction } from "@/lib/hooks";
import { today } from "@/lib/dates";

type Props = { ledger: Ledger; initial?: Transaction; onClose: () => void; onSaved: () => void };
const types = Object.entries(TRANSACTION_TYPES) as [TransactionType, string][];

/** Create and edit each mount their own form, so closing an edit leaves nothing behind. */
export function TransactionDialog({ ledger, initial, onClose, onSaved }: Props) {
  const { busy, error, run } = useAction();
  const needsSetup = !initial && (!active(ledger.accounts).length || !active(ledger.categories).length);
  if (needsSetup) return <Dialog title="ثبت تراکنش" onClose={onClose}><EmptyState icon="wallet" title="اول یک حساب و چند دسته لازم داری">
    <p>می‌توانیم حساب‌های «کارت بانکی» و «نقدی» و دسته‌های رایج را برایت بسازیم. بعداً هر کدام را خواستی عوض کن.</p>
    {error && <p className="message is-error" role="alert">{error}</p>}
    <AppButton disabled={busy} onClick={() => void run(async () => { await seedDefaults(); onSaved(); })}>{busy ? "در حال ساخت…" : "بساز و ادامه بده"}</AppButton>
    <Link className="text-link" href="/app/accounts">خودم می‌سازم</Link>
  </EmptyState></Dialog>;
  return <Dialog title={initial ? "ویرایش تراکنش" : "ثبت تراکنش"} onClose={onClose}><TransactionForm {...{ ledger, initial, onClose, onSaved }} /></Dialog>;
}

function TransactionForm({ ledger, initial, onClose, onSaved }: Props) {
  const { label, toInput, toStorage } = useCurrency(); const { busy, error, run } = useAction();
  const [type, setType] = useState<TransactionType>(initial?.transaction_type ?? "expense");
  const [amount, setAmount] = useState(initial ? toInput(initial.amount) : "");
  const [date, setDate] = useState(initial?.occurred_on ?? today());
  const [note, setNote] = useState(initial?.note ?? "");
  // An archived account or category stays selectable only on the transaction that already uses it.
  const accounts = ledger.accounts.filter((item) => !item.archived_at || item.id === initial?.account_id || item.id === initial?.to_account_id);
  const categoriesOf = (kind: TransactionType) => ledger.categories.filter((item) => item.category_type === kind && (!item.archived_at || item.id === initial?.category_id));
  const [accountId, setAccountId] = useState(initial ? initial.account_id ?? "" : accounts[0]?.id ?? "");
  const [toAccountId, setToAccountId] = useState(initial?.to_account_id ?? "");
  const [categoryId, setCategoryId] = useState(initial ? initial.category_id ?? "" : categoriesOf("expense")[0]?.id ?? "");
  const categories = categoriesOf(type); const targets = accounts.filter((item) => item.id !== accountId);

  function changeType(next: TransactionType) {
    if (next === type) return;
    setType(next); setCategoryId(categoriesOf(next)[0]?.id ?? "");
    if (next === "transfer" && !targets.some((item) => item.id === toAccountId)) setToAccountId(targets[0]?.id ?? "");
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      const value = toStorage(amount, initial?.amount);
      if (!Number.isSafeInteger(value) || value <= 0) throw new UserError("مبلغ را وارد کن.");
      if (!date) throw new UserError("تاریخ را انتخاب کن.");
      if (!accountId) throw new UserError("حساب را انتخاب کن.");
      const transfer = type === "transfer";
      if (transfer && !targets.some((item) => item.id === toAccountId)) throw new UserError("برای انتقال، یک حساب مقصد متفاوت انتخاب کن.");
      const values = { transaction_type: type, amount: value, occurred_on: date, account_id: accountId, to_account_id: transfer ? toAccountId : null, category_id: transfer ? null : categoryId || null, note: note.trim() };
      const table = createClient().from("transactions");
      must(initial ? await table.update(values).eq("id", initial.id) : await table.insert({ user_id: await currentUserId(), ...values }));
      onSaved(); onClose();
    });
  }
  const remove = () => void run(async () => { must(await createClient().from("transactions").delete().eq("id", initial!.id)); onSaved(); onClose(); });

  return <form className="form" onSubmit={submit}>
    <Segmented label="نوع تراکنش" value={type} onChange={changeType} options={types} />
    <Field label={`مبلغ (${label})`} wide><AppAmountInput className="input--hero" value={amount} onValueChange={setAmount} placeholder="۰" required autoFocus={!initial} /></Field>
    <Field label={type === "transfer" ? "از حساب" : "حساب"}><AppSelect value={accountId} onValueChange={setAccountId} options={accounts.map((item) => ({ value: item.id, label: item.name }))} /></Field>
    {type === "transfer"
      ? <Field label="به حساب"><AppSelect value={targets.some((item) => item.id === toAccountId) ? toAccountId : ""} onValueChange={setToAccountId} options={targets.map((item) => ({ value: item.id, label: item.name }))} placeholder={targets.length ? undefined : "حساب دیگری نداری"} /></Field>
      : <Field label="دسته"><AppSelect value={categoryId} onValueChange={setCategoryId} options={categories.map((item) => ({ value: item.id, label: item.name }))} placeholder="بدون دسته" /></Field>}
    <DateField label="تاریخ" value={date} onChange={setDate} />
    <Field label="یادداشت (اختیاری)"><AppInput value={note} maxLength={1000} onChange={(event) => setNote(event.target.value)} /></Field>
    {error && <p className="message is-error" role="alert">{error}</p>}
    <footer className="form__footer">{initial && <DeleteButton onDelete={remove} disabled={busy} />}<AppButton disabled={busy}>{busy ? "در حال ذخیره…" : initial ? "ذخیره تغییرات" : "ثبت تراکنش"}</AppButton></footer>
  </form>;
}
