"use client";

import { FormEvent, useState } from "react";
import { DateField } from "@/components/app-date-picker";
import { useCurrency } from "@/components/currency-provider";
import { Dialog, Money } from "@/components/panel";
import { AppAmountInput, AppButton, DeleteButton, Field } from "@/components/ui-controls";
import { Confetti, Vessel } from "@/components/vessel";
import { goalIcon } from "@/lib/category-icon";
import { today } from "@/lib/dates";
import { must, UserError } from "@/lib/errors";
import { currentUserId, swatch } from "@/lib/finance";
import { useAction } from "@/lib/hooks";
import { leftOf, savedOf, type Goal } from "@/lib/plans";
import { createClient } from "@/lib/supabase/client";

/** Money into a goal: how much is missing, all of it with one press, and never more than that. A full goal only shows what was put in. */
export function GoalDeposit({ goal, onClose, onSaved }: { goal: Goal; onClose: () => void; onSaved: () => void }) {
  const { label, toInput, toStorage, formatDate } = useCurrency(); const { busy, error, run } = useAction(); const [amount, setAmount] = useState(""); const [date, setDate] = useState(today); const [reached, setReached] = useState(false);
  const target = Number(goal.target_amount); const saved = savedOf(goal); const left = leftOf(goal); const value = amount ? toStorage(amount, left) : 0; const after = left - value; const look = { color: swatch(goal.color), icon: goalIcon(goal) };
  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      if (!value || !date) throw new UserError("مبلغ و تاریخ واریز را وارد کن.");
      if (after < 0) throw new UserError("این مبلغ از باقی‌ماندهٔ هدف بیشتر است.");
      must(await createClient().from("goal_contributions").insert({ user_id: await currentUserId(), goal_id: goal.id, amount: value, occurred_on: date }));
      onSaved(); if (after === 0) setReached(true); else onClose();
    });
  }
  if (reached) return <Dialog key="party" title="به هدفت رسیدی" className="dialog--party" onClose={onClose}><Confetti /><div className="party"><Vessel value={100} {...look} size="large" /><h3>{goal.name}</h3><p><Money amount={target} /> را کامل کنار گذاشتی. نوش جانت!</p><AppButton type="button" data-autofocus onClick={onClose}>عالی</AppButton></div></Dialog>;
  return <Dialog key="form" title={left > 0 ? `واریز به «${goal.name}»` : `واریزهای «${goal.name}»`} onClose={onClose}>
    <div className="deposit"><Vessel value={(saved + Math.min(value, left)) / target * 100} {...look} /><div aria-live="polite">{left <= 0 ? <><strong>کامل شد</strong><small><Money amount={saved} /> کنار گذاشته‌ای</small></> : <><small>{after < 0 ? "بیشتر از باقی‌مانده است؛ فقط" : value ? after ? "بعد از این واریز" : "با این واریز" : "تا هدف"}</small><strong>{after === 0 ? "کامل می‌شود" : <><Money amount={after < 0 ? left : after} /> مانده</>}</strong><small><Money amount={saved} compact /> از <Money amount={target} compact /></small></>}</div></div>
    {left > 0 && <form className="form" onSubmit={submit}>
      <Field label={`مبلغ (${label})`} wide><AppAmountInput className="input--hero" value={amount} onValueChange={setAmount} placeholder="۰" required autoFocus /></Field>
      <div className="presets field--wide"><button type="button" className="chip" onClick={() => setAmount(toInput(left))}>همهٔ باقی‌مانده</button></div>
      <DateField label="تاریخ" wide value={date} onChange={setDate} />
      {error && <p className="message is-error" role="alert">{error}</p>}
      <footer className="form__footer"><AppButton disabled={busy}>{busy ? "در حال ثبت…" : "ثبت واریز"}</AppButton></footer>
    </form>}
    {goal.goal_contributions.length > 0 && <>{left > 0 && <h3 className="section-label">واریزهای قبلی</h3>}<div className="history">{[...goal.goal_contributions].sort((a, b) => b.occurred_on.localeCompare(a.occurred_on)).map((item) => <div className="row row--slim" key={item.id}><span className="row__text"><small>{formatDate(item.occurred_on)}</small></span><b><Money amount={item.amount} /></b><DeleteButton disabled={busy} confirmLabel="مطمئنی؟" onDelete={() => void run(async () => { must(await createClient().from("goal_contributions").delete().eq("id", item.id)); onSaved(); })} /></div>)}</div>{left <= 0 && error && <p className="message is-error" role="alert">{error}</p>}</>}
  </Dialog>;
}
