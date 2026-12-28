"use client";

import { FormEvent, useState } from "react";
import { DateField } from "@/components/app-date-picker";
import { AskAiButton, useUnits } from "@/components/ai-parts";
import { useCurrency } from "@/components/currency-provider";
import { Card, Dialog, EmptyState, Loading, Money, PageHeader, Ring } from "@/components/panel";
import { AppAmountInput, AppButton, AppColorPicker, AppIconPicker, AppInput, DeleteButton, Field } from "@/components/ui-controls";
import { createClient } from "@/lib/supabase/client";
import { must, UserError } from "@/lib/errors";
import { plain, PROMPTS, recentMonths } from "@/lib/ai";
import { currentUserId, perCalendar, readBook, swatch, totals } from "@/lib/finance";
import { goalIcon, iconFor, PICKABLE } from "@/lib/category-icon";
import { dueState, loadGoals, savedOf, type Goal } from "@/lib/plans";
import { useAction, useQuery } from "@/lib/hooks";
import { removeWithUndo } from "@/lib/undo";
import { monthLabel, today } from "@/lib/dates";

const percent = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 0 });

const loadPage = perCalendar(async (calendar) => { const [goals, book] = await Promise.all([loadGoals(), readBook(calendar)]); return { goals, book }; });

export function GoalsWorkspace() {
  const { ready, formatDate, calendar } = useCurrency(); const { data: page, error, reload } = useQuery(loadPage[calendar]); const data = page?.goals; const units = useUnits();
  const [dialog, setDialog] = useState<Goal | "new" | null>(null); const [payingId, setPaying] = useState<string | null>(null); const paying = data?.find((goal) => goal.id === payingId);
  const question = () => {
    const { months } = page!.book;
    const lines = [`Currency: ${units.label}`, `Today: ${today()}`, "Recent months (the last one is still in progress):", ...recentMonths(6, units.calendar).map((key) => { const sums = totals(months.get(key) ?? []); return `${monthLabel(key, units.calendar)}: income ${plain(sums.income, units)}, expenses ${plain(sums.expense, units)}, surplus ${plain(sums.net, units)}`; })];
    if (data!.length) lines.push("Current goals:", ...data!.map((goal) => `- ${goal.name}: ${plain(savedOf(goal), units)} saved of ${plain(goal.target_amount, units)}${goal.target_date ? `, deadline ${goal.target_date}` : ""}`));
    return { purpose: "goals", title: "پیشنهاد هدف", system: PROMPTS.goals, input: lines.join("\n") };
  };
  return <>
    <PageHeader title="هدف‌ها" description="برای چیزی که می‌خواهی، قدم‌به‌قدم پس‌انداز کن">{data && ready && <AskAiButton label="پیشنهاد هدف" build={question} />}<AppButton icon="plus" disabled={!ready} onClick={() => setDialog("new")}>هدف تازه</AppButton></PageHeader>
    {!data || !ready ? <Loading shape="tiles" error={error} retry={reload} /> : !data.length ? <Card><EmptyState icon="target" title="هنوز هدفی نداری"><p>سفر، پیش‌پرداخت خانه یا یک پس‌انداز اضطراری؛ مبلغش را بنویس و شروع کن.</p></EmptyState></Card> : <div className="tiles">{data.map((goal) => { const saved = savedOf(goal); const share = saved / goal.target_amount * 100; const due = goal.target_date && share < 100 ? dueState(goal.target_date) : null; return <article className="card tile tile--tint" style={{ "--tint": swatch(goal.color) } as React.CSSProperties} key={goal.id}>
      <span className="tile__head"><Ring value={share} color={swatch(goal.color)} icon={goalIcon(goal)} /><strong>{goal.name}</strong><small>{percent.format(Math.floor(share))}٪</small></span>
      <span className="tile__line"><b><Money amount={saved} compact /></b><small>از <Money amount={goal.target_amount} compact /></small></span>
      <small>{share >= 100 ? "به هدف رسیدی" : <><Money amount={goal.target_amount - saved} /> مانده</>}{goal.target_date && ` · تا ${formatDate(goal.target_date)}`}</small>
      {due && <small className={due.state === "late" ? "is-negative" : due.days <= 30 ? "is-warning" : ""}>{due.state === "late" ? `مهلتش ${due.text}` : due.days === 0 ? "مهلتش امروز است" : `${due.text}${due.days > 30 ? ` · ماهی حدود ` : ""}`}{due.days > 30 && <Money amount={Math.ceil((goal.target_amount - saved) / (due.days / 30.4))} compact />}</small>}
      {goal.note && <small className="tile__note">{goal.note}</small>}
      <span className="tile__actions"><AppButton variant="soft" onClick={() => setPaying(goal.id)}>واریز</AppButton><AppButton variant="ghost" onClick={() => setDialog(goal)}>ویرایش</AppButton></span>
    </article>; })}</div>}
    {dialog && <GoalDialog key={dialog === "new" ? "new" : dialog.id} initial={dialog === "new" ? undefined : dialog} onClose={() => setDialog(null)} onSaved={reload} />}
    {paying && <ContributionDialog goal={paying} onClose={() => setPaying(null)} onSaved={reload} />}
  </>;
}

function GoalDialog({ initial, onClose, onSaved }: { initial?: Goal; onClose: () => void; onSaved: () => void }) {
  const { label, toInput, toStorage } = useCurrency(); const { busy, error, run } = useAction();
  const [name, setName] = useState(initial?.name ?? ""); const [amount, setAmount] = useState(initial ? toInput(initial.target_amount) : ""); const [deadline, setDeadline] = useState(initial?.target_date ?? ""); const [note, setNote] = useState(initial?.note ?? ""); const [color, setColor] = useState(initial ? swatch(initial.color) : "#257de0"); const [picked, setPicked] = useState(initial?.icon ? goalIcon(initial) : null); const icon = picked ?? iconFor(name, "target"); const [saved, setSaved] = useState("");
  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      const target_amount = toStorage(amount, initial?.target_amount);
      if (!name.trim() || !target_amount) throw new UserError("نام و مبلغ هدف را وارد کن.");
      const values = { name: name.trim(), target_amount, target_date: deadline || null, note: note.trim(), color, icon: picked }; const db = createClient();
      if (initial) must(await db.from("goals").update(values).eq("id", initial.id));
      else {
        const user_id = await currentUserId(); const goal = must(await db.from("goals").insert({ user_id, ...values }).select("id").single())!; const amount = toStorage(saved);
        if (amount) { const first = await db.from("goal_contributions").insert({ user_id, goal_id: goal.id, amount, occurred_on: today() }); if (first.error) await db.from("goals").delete().eq("id", goal.id); must(first); }
      }
      onSaved(); onClose();
    });
  }
  const remove = () => void run(async () => { await removeWithUndo("هدف حذف شد.", "goals", [initial!.id], [{ table: "goal_contributions", column: "goal_id" }]); onClose(); });
  return <Dialog title={initial ? "ویرایش هدف" : "هدف تازه"} onClose={onClose}><form className="form" onSubmit={submit}>
    <Field label="نام هدف" wide><AppInput value={name} maxLength={100} required autoFocus={!initial} onChange={(event) => setName(event.target.value)} /></Field>
    <Field label={`مبلغ هدف (${label})`}><AppAmountInput value={amount} onValueChange={setAmount} required /></Field>
    <DateField label="مهلت (اختیاری)" optional value={deadline} onChange={setDeadline} />
    {!initial && <Field label={`تا الان پس‌انداز کرده‌ای (${label}، اختیاری)`} wide><AppAmountInput value={saved} onValueChange={setSaved} placeholder="۰" /></Field>}
    <Field label="یادداشت (اختیاری)" wide><AppInput value={note} maxLength={1000} onChange={(event) => setNote(event.target.value)} /></Field>
    <div className="field field--wide"><span>آیکون</span><AppIconPicker value={icon} onValueChange={setPicked} options={PICKABLE} color={color} /></div>
    <div className="field field--wide"><span>رنگ</span><AppColorPicker value={color} onValueChange={setColor} /></div>
    {error && <p className="message is-error" role="alert">{error}</p>}
    <footer className="form__footer">{initial && <DeleteButton undoable onDelete={remove} disabled={busy} label="حذف هدف" />}<AppButton disabled={busy}>{busy ? "در حال ذخیره…" : "ذخیره"}</AppButton></footer>
  </form></Dialog>;
}

function ContributionDialog({ goal, onClose, onSaved }: { goal: Goal; onClose: () => void; onSaved: () => void }) {
  const { label, toStorage, formatDate } = useCurrency(); const { busy, error, run } = useAction(); const [amount, setAmount] = useState(""); const [date, setDate] = useState(today);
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
  </form>
    {goal.goal_contributions.length > 0 && <><h3 className="section-label">واریزهای قبلی</h3><div className="history">{[...goal.goal_contributions].sort((a, b) => b.occurred_on.localeCompare(a.occurred_on)).map((item) => <div className="row row--slim" key={item.id}><span className="row__text"><small>{formatDate(item.occurred_on)}</small></span><b><Money amount={item.amount} /></b><DeleteButton disabled={busy} confirmLabel="مطمئنی؟" onDelete={() => void run(async () => { must(await createClient().from("goal_contributions").delete().eq("id", item.id)); onSaved(); })} /></div>)}</div></>}
  </Dialog>;
}
