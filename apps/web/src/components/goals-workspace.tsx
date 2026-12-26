"use client";

import { FormEvent, useState } from "react";
import { DateField } from "@/components/app-date-picker";
import { useCurrency } from "@/components/currency-provider";
import { Card, Dialog, EmptyState, Loading, Money, PageHeader, Progress } from "@/components/panel";
import { AppAmountInput, AppButton, AppColorPicker, AppInput, DeleteButton, Field } from "@/components/ui-controls";
import { createClient } from "@/lib/supabase/client";
import { must, UserError } from "@/lib/errors";
import { currentUserId, fetchAll, swatch } from "@/lib/finance";
import { useAction, useQuery } from "@/lib/hooks";
import { today } from "@/lib/dates";

type Goal = { id: string; name: string; target_amount: number; target_date: string | null; note: string; color: string; goal_contributions: { amount: number }[] };
const loadGoals = () => { const db = createClient(); return fetchAll<Goal>((from, to) => db.from("goals").select("id,name,target_amount,target_date,note,color,goal_contributions(amount)", { count: "exact" }).is("archived_at", null).order("created_at", { ascending: false }).order("id").range(from, to)); };
const percent = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 0 });

export function GoalsWorkspace() {
  const { data, error, reload } = useQuery(loadGoals); const { ready, formatDate } = useCurrency();
  const [dialog, setDialog] = useState<Goal | "new" | null>(null); const [paying, setPaying] = useState<Goal | null>(null);
  return <>
    <PageHeader title="هدف‌ها" description="برای چیزی که می‌خواهی، قدم‌به‌قدم پس‌انداز کن"><AppButton icon="plus" disabled={!ready} onClick={() => setDialog("new")}>هدف تازه</AppButton></PageHeader>
    {!data || !ready ? <Loading error={error} retry={reload} /> : !data.length ? <Card><EmptyState icon="target" title="هنوز هدفی نداری"><p>سفر، پیش‌پرداخت خانه یا یک پس‌انداز اضطراری؛ مبلغش را بنویس و شروع کن.</p></EmptyState></Card> : <div className="tiles">{data.map((goal) => { const saved = goal.goal_contributions.reduce((sum, item) => sum + Number(item.amount), 0); const share = saved / goal.target_amount * 100; return <article className="card tile" key={goal.id}>
      <span className="tile__head"><i className="dot" style={{ background: swatch(goal.color) }} /><strong>{goal.name}</strong><small>{percent.format(Math.floor(share))}٪</small></span>
      <span className="tile__line"><b><Money amount={saved} compact /></b><small>از <Money amount={goal.target_amount} compact /></small></span>
      <Progress value={share} color={swatch(goal.color)} />
      <small>{share >= 100 ? "به هدف رسیدی" : <><Money amount={goal.target_amount - saved} /> مانده</>}{goal.target_date && ` · تا ${formatDate(goal.target_date)}`}</small>
      <span className="tile__actions"><AppButton variant="soft" onClick={() => setPaying(goal)}>واریز</AppButton><AppButton variant="ghost" onClick={() => setDialog(goal)}>ویرایش</AppButton></span>
    </article>; })}</div>}
    {dialog && <GoalDialog key={dialog === "new" ? "new" : dialog.id} initial={dialog === "new" ? undefined : dialog} onClose={() => setDialog(null)} onSaved={reload} />}
    {paying && <ContributionDialog goal={paying} onClose={() => setPaying(null)} onSaved={reload} />}
  </>;
}

function GoalDialog({ initial, onClose, onSaved }: { initial?: Goal; onClose: () => void; onSaved: () => void }) {
  const { label, toInput, toStorage } = useCurrency(); const { busy, error, run } = useAction();
  const [name, setName] = useState(initial?.name ?? ""); const [amount, setAmount] = useState(initial ? toInput(initial.target_amount) : ""); const [deadline, setDeadline] = useState(initial?.target_date ?? ""); const [note, setNote] = useState(initial?.note ?? ""); const [color, setColor] = useState(initial ? swatch(initial.color) : "#257de0");
  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      const target_amount = toStorage(amount, initial?.target_amount);
      if (!name.trim() || !target_amount) throw new UserError("نام و مبلغ هدف را وارد کن.");
      const values = { name: name.trim(), target_amount, target_date: deadline || null, note: note.trim(), color }; const table = createClient().from("goals");
      must(initial ? await table.update(values).eq("id", initial.id) : await table.insert({ user_id: await currentUserId(), ...values }));
      onSaved(); onClose();
    });
  }
  const remove = () => void run(async () => { must(await createClient().from("goals").delete().eq("id", initial!.id)); onSaved(); onClose(); });
  return <Dialog title={initial ? "ویرایش هدف" : "هدف تازه"} onClose={onClose}><form className="form" onSubmit={submit}>
    <Field label="نام هدف" wide><AppInput value={name} maxLength={100} required autoFocus={!initial} onChange={(event) => setName(event.target.value)} /></Field>
    <Field label={`مبلغ هدف (${label})`}><AppAmountInput value={amount} onValueChange={setAmount} required /></Field>
    <DateField label="مهلت (اختیاری)" optional value={deadline} onChange={setDeadline} />
    <Field label="یادداشت (اختیاری)" wide><AppInput value={note} maxLength={1000} onChange={(event) => setNote(event.target.value)} /></Field>
    <div className="field field--wide"><span>رنگ</span><AppColorPicker value={color} onValueChange={setColor} /></div>
    {error && <p className="message is-error" role="alert">{error}</p>}
    <footer className="form__footer">{initial && <DeleteButton onDelete={remove} disabled={busy} label="حذف هدف" />}<AppButton disabled={busy}>{busy ? "در حال ذخیره…" : "ذخیره"}</AppButton></footer>
  </form></Dialog>;
}

function ContributionDialog({ goal, onClose, onSaved }: { goal: Goal; onClose: () => void; onSaved: () => void }) {
  const { label, toStorage } = useCurrency(); const { busy, error, run } = useAction(); const [amount, setAmount] = useState(""); const [date, setDate] = useState(today);
  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      const value = toStorage(amount); if (!value || !date) throw new UserError("مبلغ و تاریخ واریز را وارد کن.");
      must(await createClient().from("goal_contributions").insert({ user_id: await currentUserId(), goal_id: goal.id, amount: value, occurred_on: date }));
      onSaved(); onClose();
    });
  }
  return <Dialog title={`واریز به «${goal.name}»`} onClose={onClose}><form className="form" onSubmit={submit}>
    <Field label={`مبلغ (${label})`} wide><AppAmountInput className="input--hero" value={amount} onValueChange={setAmount} placeholder="۰" required autoFocus /></Field>
    <DateField label="تاریخ" wide value={date} onChange={setDate} />
    {error && <p className="message is-error" role="alert">{error}</p>}
    <footer className="form__footer"><AppButton disabled={busy}>{busy ? "در حال ثبت…" : "ثبت واریز"}</AppButton></footer>
  </form></Dialog>;
}
