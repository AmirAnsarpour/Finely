"use client";

import { FormEvent, useState, type ReactNode } from "react";
import { DateField } from "@/components/app-date-picker";
import { useCurrency } from "@/components/currency-provider";
import { Icon } from "@/components/icons";
import { CountUp, Dialog, Money } from "@/components/panel";
import { AppAmountInput, AppButton, Field } from "@/components/ui-controls";
import { correction, ifBought, type Daily } from "@/lib/daily";
import { addMonths, today } from "@/lib/dates";
import { must, UserError } from "@/lib/errors";
import { ACCOUNT_TYPES, active, balances, currentUserId, type Book } from "@/lib/finance";
import { dataChanged, useAction } from "@/lib/hooks";
import { recordDue, saveRule, type Recurring } from "@/lib/recurring";
import { saveReserve } from "@/lib/settings";
import { accountFor, readBalance, rememberAccount } from "@/lib/sms";
import { createClient } from "@/lib/supabase/client";
import { showToast } from "@/lib/undo";

const short = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 1 });

/** The first thing on the overview: one number for today. `children` are the ordinary sums of the month. */
export function DailyHero({ book, rules, day, reserve, total, children }: { book: Book; rules: Recurring[] | null; day: Daily; reserve: number; total: number; children: ReactNode }) {
  const { formatDate } = useCurrency(); const [open, setOpen] = useState<"buy" | "catch-up" | "plan" | null>(null); const close = () => setOpen(null); const known = total !== 0 || book.count > 0; const lacking = ifBought(day, 0).short;
  const tools = <div className="hero-card__tools">{known && <button type="button" onClick={() => setOpen("buy")}><Icon name="cart" size={17} />این را بخرم؟</button>}<button type="button" onClick={() => setOpen("catch-up")}><Icon name="check" size={17} />موجودی واقعی</button><button type="button" onClick={() => setOpen("plan")}><Icon name="calendar" size={17} />{day.payday ? "حقوق و پس‌انداز" : "حقوقت کی می‌آید؟"}</button></div>;
  return <section className="hero-card hero-card--daily">
    <div>{!known ? <><span>موجودی کل</span><strong><CountUp amount={total} /></strong><p>بنویس الان چقدر داری، تا هر روز بگوییم چقدر می‌توانی خرج کنی.</p></>
      : day.money < 0 ? <><span>{reserve > 0 && total >= 0 ? "دست در پس‌انداز" : "موجودی ثبت‌شده‌ات منفی است"}</span><strong><CountUp amount={day.money} /></strong><p>{reserve > 0 && total >= 0 ? "کمتر از پس‌اندازی داری که کنار گذاشته‌ای." : "اگر واقعاً بیشتر از این داری، «موجودی واقعی» را بزن و مانده را بنویس."}</p></>
      : lacking ? <><span>{lacking.date === today() ? "امروز" : `تا ${formatDate(lacking.date)}`} کم داری</span><strong><CountUp amount={lacking.amount} /></strong><p>{reason(day, lacking.date) ?? "با خرج‌ها و سررسیدهای ثبت‌شده، پولت تا آن روز نمی‌رسد."} هر چیزی را که می‌شود عقب بینداز.</p></>
      : day.left < 0 ? <><span>سهم امروزت تمام شد</span><strong><CountUp amount={0} /></strong><p>امروز <Money amount={-day.left} compact /> بیشتر خرج کردی. از فردا روزی <Money amount={Math.max(0, ifBought(day, 0).before)} compact />.</p></>
      : <><span>امروز هنوز می‌توانی خرج کنی</span><strong><CountUp amount={day.left} /></strong><p>{day.payday ? <>روزی <Money amount={day.rate} compact />، تا {formatDate(day.tight)} کم نمی‌آوری.</> : <>روزی <Money amount={day.rate} compact />، تا {formatDate(day.tight)}. تاریخ حقوقت را بنویس تا دقیق‌تر شود.</>}{day.bills > 0 && <> <Money amount={day.bills} compact /> برای قسط و سررسیدها کنار رفته.</>}</p></>}
      {tools}
    </div>
    {children}
    {open === "buy" && <BuyDialog day={day} onClose={close} />}
    {open === "catch-up" && <CatchUpDialog book={book} onClose={close} />}
    {open === "plan" && <PlanDialog book={book} rules={rules} reserve={reserve} onClose={close} />}
  </section>;
}
/** The biggest thing that has to be paid until a day. */
function reason(day: Daily, date: string) { const bill = day.events.filter((event) => event.amount < 0 && event.date <= date).sort((a, b) => a.amount - b.amount)[0]; return bill ? `بزرگ‌ترین پرداخت تا آن روز «${bill.title}» است.` : null; }

function BuyDialog({ day, onClose }: { day: Daily; onClose: () => void }) {
  const { label, toStorage, formatDate } = useCurrency(); const [amount, setAmount] = useState(""); const price = amount ? toStorage(amount) : 0; const answer = price > 0 ? ifBought(day, price) : null;
  const tightly = answer?.ok && day.usual > 0 && answer.after < day.usual;
  return <Dialog title="این را بخرم؟" onClose={onClose}><form className="form" onSubmit={(event) => event.preventDefault()}>
    <Field label={`قیمتش (${label})`} wide><AppAmountInput className="input--hero" value={amount} onValueChange={setAmount} placeholder="۰" autoFocus /></Field>
    <div className={`verdict field--wide${answer ? answer.ok ? tightly ? " is-tight" : " is-yes" : " is-no" : ""}`} role="status">{!answer ? <p>قیمت را بنویس تا بگوییم با قسط‌ها و خرج روزانه‌ات جور درمی‌آید یا نه.</p> : answer.ok ? <>
      <b>{tightly ? "می‌شود، ولی سخت" : "بله، جا دارد"}</b>
      <p>بعدش تا {formatDate(day.tight)} به‌جای روزی <Money amount={Math.max(0, answer.before)} compact />، روزی <Money amount={Math.max(0, answer.after)} compact /> داری.{tightly && <> خرج معمول یک روزت <Money amount={day.usual} compact /> است.</>}</p></> : <>
      <b>الان نه</b><p>{answer.short!.date === today() ? "همین امروز" : formatDate(answer.short!.date)} حدود <Money amount={answer.short!.amount} compact /> کم می‌آوری.{answer.from ? ` از ${formatDate(answer.from)} به بعد جا می‌شود.` : " در هفته‌های پیش رو هم جا نمی‌شود."}</p></>}
      {answer?.work && <small>{answer.work < .1 ? "کمتر از یک‌دهم روز حقوقت است." : `معادل ${short.format(answer.work)} روز از حقوقت است.`}</small>}
    </div>
    <footer className="form__footer"><AppButton type="button" onClick={onClose}>باشه</AppButton></footer>
  </form></Dialog>;
}

/** For someone who did not write things down for a week: what the accounts hold now is enough, the difference becomes one entry. */
function CatchUpDialog({ book, onClose }: { book: Book; onClose: () => void }) {
  const { label, toStorage } = useCurrency(); const { busy, error, run } = useAction(); const accounts = active(book.accounts); const { byAccount } = balances(book); const [real, setReal] = useState<Record<string, { text: string; exact?: number }>>({}); const [note, setNote] = useState(""); const [message, setMessage] = useState(""); const [waiting, setWaiting] = useState<{ balance: number; digits: string | null } | null>(null);
  const { toInput } = useCurrency(); const fixes = accounts.flatMap((item) => { const entry = real[item.id]; if (!entry?.text) return []; const fix = correction(book, item.id, entry.exact ?? toStorage(entry.text)); return fix ? [{ item, fix }] : []; }); const gaps = new Map(fixes.map(({ item, fix }) => [item.id, fix]));
  const put = (id: string, balance: number) => setReal((old) => ({ ...old, [id]: { text: toInput(balance), exact: balance } }));
  function read(text: string) {
    setMessage(text); setNote(""); setWaiting(null); if (text.trim().length < 12) return; const found = readBalance(text); if (!found) return setNote("در این پیامک مانده‌ای پیدا نشد. مانده را دستی بنویس.");
    const id = accounts.find((item) => item.id === accountFor(found.account))?.id ?? (accounts.length === 1 ? accounts[0].id : undefined); setMessage(""); if (!id) return setWaiting({ balance: found.balance, digits: found.account }); put(id, found.balance); setNote("مانده از پیامک خوانده شد.");
  }
  const save = (event: FormEvent) => { event.preventDefault(); void run(async () => {
    if (!fixes.length) return onClose(); const db = createClient(); const user_id = await currentUserId(); const rows = fixes.flatMap(({ fix }) => fix.row ? [{ id: crypto.randomUUID(), user_id, ...fix.row }] : []);
    for (const { item, fix } of fixes) if (fix.opening !== undefined) must(await db.from("accounts").update({ opening_balance: fix.opening }).eq("id", item.id));
    if (rows.length) must(await db.from("transactions").insert(rows));
    dataChanged(); onClose(); showToast({ text: "موجودی‌ات درست شد.", undo: async () => {
      if (rows.length) must(await db.from("transactions").delete().in("id", rows.map((row) => row.id)));
      for (const { item, fix } of fixes) if (fix.opening !== undefined) must(await db.from("accounts").update({ opening_balance: item.opening_balance }).eq("id", item.id)); dataChanged();
    } });
  }); };
  return <Dialog title="الان واقعاً چقدر داری؟" onClose={onClose}><form className="form" onSubmit={save}>
    <p className="hint field--wide">لازم نیست تک‌تک خرج‌های جامانده یادت بیاید. مانده را بنویس یا آخرین پیامک بانک را بچسبان؛ اختلاف را یک‌جا ثبت می‌کنیم.</p>
    <Field label="آخرین پیامک بانک (اختیاری)" wide><textarea className="input" rows={2} value={message} onChange={(event) => read(event.target.value)} /></Field>
    {waiting && <div className="field field--wide"><span>این مانده برای کدام حساب است؟ (<Money amount={waiting.balance} />)</span><div className="presets">{accounts.map((item) => <button type="button" className="chip" key={item.id} onClick={() => { if (waiting.digits) rememberAccount(waiting.digits, item.id); put(item.id, waiting.balance); setWaiting(null); setNote("یادم ماند؛ دفعهٔ بعد خودم پیدایش می‌کنم."); }}>{item.name}</button>)}</div></div>}
    {note && <p className="message" role="status">{note}</p>}
    {accounts.map((item) => { const fix = gaps.get(item.id); return <div className="actual field--wide" key={item.id}><Field label={`${item.name} (${label})`}><AppAmountInput value={real[item.id]?.text ?? ""} onValueChange={(text) => setReal((old) => ({ ...old, [item.id]: { text } }))} placeholder={ACCOUNT_TYPES[item.account_type]} /></Field><small>{fix ? fix.row ? <><Money amount={Math.abs(fix.gap)} compact /> {fix.gap < 0 ? "خرج ثبت‌نشده" : "واریز ثبت‌نشده"}</> : "ماندهٔ اول این حساب می‌شود" : <>اینجا: <Money amount={byAccount.get(item.id) ?? 0} compact /></>}</small></div>; })}
    {!accounts.length && <p className="hint field--wide">اول از صفحهٔ «حساب‌ها» یک حساب بساز.</p>}
    {error && <p className="message is-error" role="alert">{error}</p>}
    <footer className="form__footer"><AppButton disabled={busy}>{busy ? "در حال ذخیره…" : "درستش کن"}</AppButton></footer>
  </form></Dialog>;
}

/** A salary is a recurring income that asks before it is recorded, because it is so often late. */
export const salaryRule = (book: Pick<Book, "accounts" | "categories">, amount: number, date: string, calendar: Recurring["calendar_type"], id: string): Recurring => ({ id, transaction_type: "income", amount, account_id: active(book.accounts)[0]?.id ?? null, to_account_id: null, category_id: active(book.categories).find((item) => item.category_type === "income" && item.name === "حقوق")?.id ?? null, note: "حقوق", tags: [], frequency: "monthly", calendar_type: calendar, start_on: date, next_on: date, end_on: null, auto: false, paused: false });
function PlanDialog({ book, rules, reserve, onClose }: { book: Book; rules: Recurring[] | null; reserve: number; onClose: () => void }) {
  const { label, calendar, toInput, toStorage } = useCurrency(); const { busy, error, run } = useAction(); const old = rules?.filter((rule) => rule.transaction_type === "income" && !rule.paused).sort((a, b) => Number(b.amount) - Number(a.amount))[0]; const [id] = useState(() => old?.id ?? crypto.randomUUID());
  const [amount, setAmount] = useState(old ? toInput(old.amount) : ""); const [date, setDate] = useState(old?.next_on ?? ""); const [keep, setKeep] = useState(reserve ? toInput(reserve) : "");
  const save = (event: FormEvent) => { event.preventDefault(); void run(async () => {
    if (rules && (amount || date)) {
      if (!amount || !date) throw new UserError("مبلغ حقوق و تاریخ بعدی‌اش را با هم بنویس."); const value = toStorage(amount, old?.amount); if (date < addMonths(today(), -1, calendar)) throw new UserError("تاریخ حقوق بعدی را بنویس، نه قبلی را.");
      if (!old || value !== Number(old.amount) || date !== old.next_on) await saveRule(old ? { ...old, amount: value, ...(date === old.next_on ? {} : { start_on: date, next_on: date, calendar_type: calendar }) } : salaryRule(book, value, date, calendar, id)); await recordDue();
    }
    const kept = keep ? toStorage(keep, reserve) : 0; if (kept !== reserve) await saveReserve(kept); dataChanged(); onClose();
  }); };
  return <Dialog title="حقوق و پس‌انداز" onClose={onClose}><form className="form" onSubmit={save}>
    {rules && <><Field label={`حقوق ماهانه (${label})`}><AppAmountInput value={amount} onValueChange={setAmount} placeholder="۰" autoFocus={!old} /></Field><DateField label="بعدی کی می‌آید؟" optional value={date} onChange={setDate} />
      <p className="hint field--wide">تا خودت تأیید نکنی که رسیده، به موجودی اضافه‌اش نمی‌کنیم. درآمد نامنظم داری؟ کمترین مقداری را بنویس که از آن مطمئنی.</p></>}
    <Field label={`چقدرش را اصلاً حساب نکنم؟ (${label})`} wide><AppAmountInput value={keep} onValueChange={setKeep} placeholder="مثلاً پس‌انداز یا پول پیش خانه" /></Field>
    {error && <p className="message is-error" role="alert">{error}</p>}
    <footer className="form__footer"><AppButton disabled={busy}>{busy ? "در حال ذخیره…" : "ذخیره"}</AppButton></footer>
  </form></Dialog>;
}
