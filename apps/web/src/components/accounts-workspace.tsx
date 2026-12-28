"use client";

import { FormEvent, useState } from "react";
import { useCurrency } from "@/components/currency-provider";
import { Badge, Card, CountUp, Dialog, EmptyState, Loading, Money, PageHeader } from "@/components/panel";
import { AppAmountInput, AppButton, AppColorPicker, AppInput, AppSelect, DeleteButton, Field } from "@/components/ui-controls";
import { createClient } from "@/lib/supabase/client";
import { must, UserError } from "@/lib/errors";
import { ACCOUNT_TYPES, active, balances, currentUserId, loadBook, swatch, type Account } from "@/lib/finance";
import { accountIcon } from "@/lib/category-icon";
import { changeWithUndo } from "@/lib/undo";
import { useAction, useQuery } from "@/lib/hooks";

const number = new Intl.NumberFormat("fa-IR");

export function AccountsWorkspace() {
  const { ready, calendar } = useCurrency(); const { data, error, reload } = useQuery(loadBook[calendar]); const [dialog, setDialog] = useState<Account | "new" | null>(null);
  const summary = data && balances(data); const accounts = active(data?.accounts ?? []);
  return <>
    <PageHeader title="حساب‌ها" description="کارت، کیف پول و پول نقد، هر کدام با ماندهٔ واقعی"><AppButton icon="plus" disabled={!ready} onClick={() => setDialog("new")}>حساب تازه</AppButton></PageHeader>
    {!summary || !ready ? <Loading shape="hero-tiles" error={error} retry={reload} /> : !accounts.length ? <Card><EmptyState icon="wallet" title="هنوز حسابی نداری"><p>اولین حسابت را بساز تا تراکنش‌ها جایی برای نشستن داشته باشند.</p></EmptyState></Card> : <>
      <section className="hero-card"><div><span>موجودی کل</span><strong><CountUp amount={summary.total} /></strong></div></section>
      <div className="tiles">{accounts.map((account) => <button type="button" className="card tile tile--tint" style={{ "--tint": swatch(account.color) } as React.CSSProperties} key={account.id} onClick={() => setDialog(account)}>
        <span className="tile__head"><Badge icon={accountIcon(account.account_type)} color={swatch(account.color)} /><strong>{account.name}</strong><small>{ACCOUNT_TYPES[account.account_type]}</small></span>
        <b className={(summary.byAccount.get(account.id) ?? 0) < 0 ? "is-negative" : ""}><Money amount={summary.byAccount.get(account.id) ?? 0} /></b>
        <small>ماندهٔ اولیه: <Money amount={account.opening_balance} /></small>
        <span className="tile__flow"><small>درآمد <Money amount={data!.flows.get(account.id)?.income ?? 0} compact /></small><small>هزینه <Money amount={data!.flows.get(account.id)?.expense ?? 0} compact /></small><small>{number.format(data!.flows.get(account.id)?.count ?? 0)} تراکنش</small></span>
      </button>)}</div></>}
    {dialog && <AccountDialog key={dialog === "new" ? "new" : dialog.id} initial={dialog === "new" ? undefined : dialog} onClose={() => setDialog(null)} onSaved={reload} />}
  </>;
}

function AccountDialog({ initial, onClose, onSaved }: { initial?: Account; onClose: () => void; onSaved: () => void }) {
  const { label, toInput, toStorage } = useCurrency(); const { busy, error, run } = useAction();
  const [name, setName] = useState(initial?.name ?? ""); const [type, setType] = useState(initial?.account_type ?? "bank"); const [color, setColor] = useState(initial ? swatch(initial.color) : "#257de0");
  const [opening, setOpening] = useState(initial?.opening_balance ? toInput(initial.opening_balance) : ""); const [debt, setDebt] = useState((initial?.opening_balance ?? 0) < 0);
  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      if (!name.trim()) throw new UserError("برای حساب یک نام بنویس.");
      const amount = opening ? toStorage(opening, initial?.opening_balance) : 0;
      const values = { name: name.trim(), account_type: type, color, opening_balance: debt ? -amount : amount };
      const table = createClient().from("accounts");
      must(initial ? await table.update(values).eq("id", initial.id) : await table.insert({ user_id: await currentUserId(), ...values }));
      onSaved(); onClose();
    });
  }
  const archive = () => void run(async () => { await changeWithUndo("حساب حذف شد و مانده‌اش از موجودی کل کم شد.", "accounts", [{ id: initial!.id, archived_at: null as string | null }], { archived_at: new Date().toISOString() }); onClose(); });
  return <Dialog title={initial ? "ویرایش حساب" : "حساب تازه"} onClose={onClose}><form className="form" onSubmit={submit}>
    <Field label="نام"><AppInput value={name} maxLength={80} required autoFocus={!initial} onChange={(event) => setName(event.target.value)} /></Field>
    <Field label="نوع"><AppSelect value={type} onValueChange={setType} options={Object.entries(ACCOUNT_TYPES).map(([value, text]) => ({ value, label: text }))} /></Field>
    <Field label={`ماندهٔ اولیه (${label})`} wide><AppAmountInput value={opening} onValueChange={setOpening} placeholder="۰" /></Field>
    <label className="check"><input type="checkbox" checked={debt} onChange={(event) => setDebt(event.target.checked)} />این مبلغ بدهی است (ماندهٔ منفی)</label>
    <div className="field field--wide"><span>رنگ</span><AppColorPicker value={color} onValueChange={setColor} /></div>
    {error && <p className="message is-error" role="alert">{error}</p>}
    <footer className="form__footer">{initial && <DeleteButton undoable onDelete={archive} disabled={busy} label="حذف حساب" />}<AppButton disabled={busy}>{busy ? "در حال ذخیره…" : "ذخیره"}</AppButton></footer>
  </form></Dialog>;
}
