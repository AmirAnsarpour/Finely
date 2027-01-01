"use client";

import { FormEvent, useState, type ReactNode } from "react";
import { DateField } from "@/components/app-date-picker";
import { useCurrency } from "@/components/currency-provider";
import { Icon, type IconName } from "@/components/icons";
import { CountUp, Dialog, Money } from "@/components/panel";
import { AppAmountInput, AppButton, Field, Segmented } from "@/components/ui-controls";
import { besides, correction, ifBought, type Daily } from "@/lib/daily";
import { addMonths, dateParts, monthEnd, monthKey, monthName, shiftMonth, today } from "@/lib/dates";
import { must, UserError } from "@/lib/errors";
import { ACCOUNT_TYPES, active, balances, currentUserId, type Book } from "@/lib/finance";
import { dataChanged, useAction } from "@/lib/hooks";
import { recordDue, saveRule, type Recurring } from "@/lib/recurring";
import { saveReserve, type Reserve } from "@/lib/settings";
import { accountFor, readBalance, rememberAccount } from "@/lib/sms";
import { createClient } from "@/lib/supabase/client";
import { showToast } from "@/lib/undo";

const short = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 1 });

/** The first thing on the overview: what there is besides the money set aside, how much of it is spoken for, and what that leaves for today. `children` are the ordinary sums of the month. */
export function DailyHero({ book, rules, day, reserve, total, children }: { book: Book; rules: Recurring[] | null; day: Daily; reserve: Reserve; total: number; children: ReactNode }) {
  const { formatDate, calendar } = useCurrency(); const [open, setOpen] = useState<"buy" | "catch-up" | "plan" | "keep" | null>(null); const close = () => setOpen(null); const known = total !== 0 || book.count > 0; const lacking = ifBought(day, 0).short; const kept = reserve.amount;
  const free = Math.max(0, day.money - day.bills); const bills = Math.min(day.bills, Math.max(0, day.money)); const share = (amount: number) => ({ flexGrow: amount / (free + bills + kept || 1) });
  // Within the year, the day and the month say enough.
  const soon = (date: string) => date < addMonths(today(), 11, calendar) ? `${short.format(dateParts(date, calendar).d)} ${monthName(monthKey(date, calendar), calendar)}` : formatDate(date);
  const now = !known ? null
    : day.money < 0 ? kept > 0 && total >= 0 ? { tone: "is-bad", label: "دست در پس‌انداز", amount: -day.money, text: "این‌قدر از پولی که کنار گذاشته بودی هم خرج شده." } : { tone: "is-bad", label: "موجودی ثبت‌شده‌ات منفی است", amount: day.money, text: "اگر واقعاً بیشتر از این داری، «موجودی واقعی» را بزن و مانده را بنویس." }
    : lacking ? { tone: "is-bad", label: `${lacking.date === today() ? "امروز" : `تا ${formatDate(lacking.date)}`} کم داری`, amount: lacking.amount, text: <>{reason(day, lacking.date) ?? "با خرج‌ها و سررسیدهای ثبت‌شده، پولت تا آن روز نمی‌رسد."} هر چیزی را که می‌شود عقب بینداز.</> }
    : day.left < 0 ? { tone: "is-over", label: "سهم امروزت تمام شد", amount: 0, text: <>امروز <Money amount={-day.left} compact /> بیشتر خرج کردی. از فردا روزی <Money amount={Math.max(0, ifBought(day, 0).before)} compact />.</> }
    : { tone: "", label: "امروز می‌توانی خرج کنی", amount: day.left, text: day.spent ? <>از روزی <Money amount={day.rate} compact />، تا {formatDate(day.tight)}</> : <>و هر روز همین‌قدر، تا {formatDate(day.tight)}</> };
  const tool = (name: NonNullable<typeof open>, icon: IconName, text: string) => <button type="button" onClick={() => setOpen(name)}><Icon name={icon} size={17} />{text}</button>;
  const salary = rules?.some((rule) => rule.transaction_type === "income" && !rule.paused);
  // The colour says it before the number is read: blue is fine, dusk means most of today is spent, orange that all of it is, red that money is missing.
  const mood = !now ? "calm" : now.tone === "is-bad" ? "bad" : now.tone === "is-over" ? "over" : day.spent > 0 && day.left <= day.rate * .3 ? "near" : "calm";
  // A balance below zero is the message itself, so it is not said twice.
  return <section className="hero-card hero-card--daily" data-mood={mood}>
    <div className="hero__main">
      {now?.amount !== besides(total, kept) && <div className={`hero__total${now ? "" : " is-alone"}`}><span>{kept > 0 ? "موجودی، بدون پول کنار گذاشته" : "موجودی"}</span><strong><CountUp amount={besides(total, kept)} /></strong>{!known && <p>بنویس الان چقدر داری، تا هر روز بگوییم چقدر می‌توانی خرج کنی.</p>}</div>}
      {now && <div className={`hero__today ${now.tone}`.trim()}><span>{now.label}</span><strong><CountUp amount={now.amount} /></strong><p>{now.text}</p></div>}
      {known && (kept > 0 || bills > 0) && <div className="hero__split">
        <div className="hero__bar" aria-hidden><i className="is-free" style={share(free)} />{bills > 0 && <i className="is-bills" style={share(bills)} />}{kept > 0 && <i className="is-kept" style={share(kept)} />}</div>
        <ul className="hero__parts">{bills > 0 && <><li><i className="is-free" />آزاد<b><Money amount={free} compact /></b></li><li><i className="is-bills" />قسط و سررسید<b><Money amount={bills} compact /></b></li></>}{kept > 0 && <><li><button type="button" onClick={() => setOpen("keep")}><i className="is-kept" />کنار گذاشته<b><Money amount={kept} compact /></b>{reserve.until && <small>تا {soon(reserve.until)}</small>}</button></li><li>کل<b><Money amount={total} compact /></b></li></>}</ul></div>}
    </div>
    <div className="hero-card__tools">{known && tool("keep", "lock", "کنار بگذار")}{known && tool("buy", "cart", "این را بخرم؟")}{tool("catch-up", "check", "موجودی واقعی")}{!salary && tool("plan", "calendar", "حقوقت کی می‌آید؟")}</div>
    {children}
    {open === "buy" && <BuyDialog day={day} onClose={close} />}
    {open === "catch-up" && <CatchUpDialog book={book} onClose={close} />}
    {open === "plan" && <PlanDialog book={book} rules={rules} onClose={close} />}
    {open === "keep" && <KeepDialog reserve={reserve} money={day.money + kept} bills={bills} onClose={close} />}
  </section>;
}

/** Money that is in the account but not to be spent, such as the rent at the end of the month. */
function KeepDialog({ reserve, money, bills, onClose }: { reserve: Reserve; /** What there is to keep from. */ money: number; /** Needed for what is due before long. */ bills: number; onClose: () => void }) {
  const { label, calendar, toInput, toStorage, formatDate } = useCurrency(); const { busy, error, run } = useAction(); const month = monthKey(today(), calendar); const last = monthEnd(month, calendar); const end = last > today() ? last : monthEnd(shiftMonth(month, 1), calendar);
  const [amount, setAmount] = useState(reserve.amount ? toInput(reserve.amount) : ""); const [scope, setScope] = useState<"month" | "day" | "always">(!reserve.amount || reserve.until === end ? "month" : reserve.until ? "day" : "always"); const [date, setDate] = useState(reserve.until ?? "");
  const value = amount ? toStorage(amount, reserve.amount || undefined) : 0; const until = scope === "month" ? end : scope === "day" ? date : null; const left = money - value;
  const save = (next: Reserve) => void run(async () => { if (next.until !== null && next.until <= today()) throw new UserError("روزی را بنویس که هنوز نیامده."); await saveReserve(next); dataChanged(); onClose(); });
  return <Dialog title="کنار بگذار" onClose={onClose}><form className="form" onSubmit={(event) => { event.preventDefault(); if (value) save({ amount: value, until }); else if (reserve.amount) save({ amount: 0, until: null }); else onClose(); }}>
    <Field label={`چقدر خرج نشود؟ (${label})`} wide><AppAmountInput className="input--hero" value={amount} onValueChange={setAmount} placeholder="۰" autoFocus /></Field>
    <Segmented label="تا کی" value={scope} onChange={setScope} options={[["month", "تا آخر ماه"], ["day", "تا یک روز"], ["always", "همیشه"]]} />
    {scope === "day" && <DateField label="تا چه روزی؟" wide value={date} onChange={setDate} />}
    <p className="hint field--wide">{value > 0 && (left < 0 ? <><Money amount={-left} compact /> بیشتر از چیزی است که داری. </> : <><Money amount={Math.max(0, left - bills)} compact /> آزاد می‌ماند. </>)}پول در حسابت می‌ماند، فقط جزو خرج روزانه نمی‌آید{until ? ` و ${formatDate(until)} آزاد می‌شود` : ""}. اگر خرجی بخواهد از آن بردارد، خبرت می‌کنیم.</p>
    {error && <p className="message is-error" role="alert">{error}</p>}
    <footer className="form__footer">{reserve.amount > 0 && <AppButton type="button" variant="ghost" className="form__aside" disabled={busy} onClick={() => save({ amount: 0, until: null })}>آزادش کن</AppButton>}<AppButton disabled={busy}>{busy ? "در حال ذخیره…" : "کنار بگذار"}</AppButton></footer>
  </form></Dialog>;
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
/** Only for someone without a salary yet. Afterwards it is changed with the other recurring ones. */
function PlanDialog({ book, rules, onClose }: { book: Book; rules: Recurring[] | null; onClose: () => void }) {
  const { label, calendar, toStorage } = useCurrency(); const { busy, error, run } = useAction(); const [id] = useState(() => crypto.randomUUID());
  const [amount, setAmount] = useState(""); const [date, setDate] = useState("");
  const save = (event: FormEvent) => { event.preventDefault(); void run(async () => {
    if (rules && (amount || date)) {
      if (!amount || !date) throw new UserError("مبلغ حقوق و تاریخ بعدی‌اش را با هم بنویس."); const value = toStorage(amount); if (date < addMonths(today(), -1, calendar)) throw new UserError("تاریخ حقوق بعدی را بنویس، نه قبلی را.");
      await saveRule(salaryRule(book, value, date, calendar, id)); await recordDue();
    }
    dataChanged(); onClose();
  }); };
  return <Dialog title="حقوق" onClose={onClose}><form className="form" onSubmit={save}>
    {rules && <><Field label={`حقوق ماهانه (${label})`}><AppAmountInput value={amount} onValueChange={setAmount} placeholder="۰" autoFocus /></Field><DateField label="بعدی کی می‌آید؟" optional value={date} onChange={setDate} />
      <p className="hint field--wide">تا خودت تأیید نکنی که رسیده، به موجودی اضافه‌اش نمی‌کنیم. درآمد نامنظم داری؟ کمترین مقداری را بنویس که از آن مطمئنی.</p></>}
    {error && <p className="message is-error" role="alert">{error}</p>}
    <footer className="form__footer"><AppButton disabled={busy}>{busy ? "در حال ذخیره…" : "ذخیره"}</AppButton></footer>
  </form></Dialog>;
}
