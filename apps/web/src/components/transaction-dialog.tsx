"use client";

import { FormEvent, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { DateField } from "@/components/app-date-picker";
import { useAi } from "@/components/ai-parts";
import { useCurrency } from "@/components/currency-provider";
import { Icon } from "@/components/icons";
import { Badge, Dialog, EmptyState, Loading, Money } from "@/components/panel";
import { AppAmountInput, AppButton, AppInput, AppSelect, DeleteButton, Field, Segmented, TagInput } from "@/components/ui-controls";
import { createClient } from "@/lib/supabase/client";
import { askAi } from "@/lib/ai";
import { correction, fromKept } from "@/lib/daily";
import { stableId } from "@/lib/ids";
import { isBusy, must, UserError } from "@/lib/errors";
import { drop, flush, keep, owner, waitingOf, type Waiting } from "@/lib/outbox";
import { active, categoryOptions, currentUserId, loadSimilar, loadSplit, NO_CATEGORY, seedDefaults, swatch, treeOf, TRANSACTION_TYPES, type Book, type Category, type Transaction, type TransactionType } from "@/lib/finance";
import { loadReserve } from "@/lib/settings";
import { useAction, useGlide, usePhone, useQuery, useSettled } from "@/lib/hooks";
import { categoryIcon } from "@/lib/category-icon";
import { formatDate, today } from "@/lib/dates";
import { dueDates, FREQUENCIES, loadRecurring, MAX_PAST, nextAfter, record, recordDue, saveRule, TOO_OLD, type Frequency, type Pending, type Recurring } from "@/lib/recurring";
import { settleArrival, type Arrival } from "@/lib/inbox";
import { accountFor, looksLikeBank, parseBankSms, rememberAccount } from "@/lib/sms";
import { removeWithUndo, showToast } from "@/lib/undo";
import { balanceAfter, categoryFromHistory, knownTags } from "@/lib/insights";

type Part = { id: string; categoryId: string; amount: string; /** Kept exact: the field may show it rounded. */ exact?: number };
const store = (rows: object[], old?: string) => { try { keep(rows as Waiting["rows"], old); } catch { throw new UserError("اینترنتت قطع است و روی این دستگاه هم جا نیست. وصل که شدی دوباره بزن."); } };
type Props = { book: Book; initial?: Transaction; /** All parts of a divided purchase, when that is what is edited. */ siblings?: Transaction[]; /** What the phone sent, to be confirmed. */ arrival?: Arrival; /** An occurrence of a recurring rule to confirm; its values can still be changed. */ pending?: Pending; /** A message shared from the phone, to fill the form with. */ text?: string; onClose: () => void; onSaved: () => void };
const fa = new Intl.NumberFormat("fa-IR");
const knownAccount = (book: Book, digits: string | null) => active(book.accounts).find((item) => item.id === accountFor(digits));
const types = Object.entries(TRANSACTION_TYPES) as [TransactionType, string][];

/** Create and edit each mount their own form, so closing an edit leaves nothing behind. */
export function TransactionDialog({ book, initial, pending, arrival, text, onClose, onSaved }: Props) {
  const { busy, error, run } = useAction();
  const needsSetup = !initial && (!active(book.accounts).length || !active(book.categories).length);
  if (needsSetup) return <Dialog title="ثبت تراکنش" onClose={onClose}><EmptyState icon="wallet" title="اول یک حساب و چند دسته لازم داری">
    <p>می‌توانیم حساب‌های «کارت بانکی» و «نقدی» و دسته‌های رایج را برایت بسازیم. بعداً هر کدام را خواستی عوض کن.</p>
    {error && <p className="message is-error" role="alert">{error}</p>}
    <AppButton disabled={busy} onClick={() => void run(async () => { await seedDefaults(); onSaved(); })}>{busy ? "در حال ساخت…" : "بساز و ادامه بده"}</AppButton>
    <Link className="text-link" href="/app/accounts">خودم می‌سازم</Link>
  </EmptyState></Dialog>;
  const form = { book, initial, pending, arrival, text, onClose, onSaved };
  return <Dialog title={initial ? "ویرایش تراکنش" : pending ? "ثبت نوبت" : "ثبت تراکنش"} onClose={onClose}>{initial?.split_id ? <SplitForm {...form} split={initial.split_id} /> : <TransactionForm {...form} />}</Dialog>;
}

/** The parts are edited together, whichever of them was opened. */
function SplitForm({ split, ...props }: Props & { split: string }) {
  const [load] = useState(() => () => loadSplit(split)); const [rows, setRows] = useState<Transaction[] | null>(null); const { error, run } = useAction();
  const read = useEffectEvent(() => void run(async () => setRows(await load()))); useEffect(() => { const timer = setTimeout(read); return () => clearTimeout(timer); }, []);
  if (!rows) return <Loading error={error || undefined} retry={() => void run(async () => setRows(await load()))} />;
  return <TransactionForm {...props} siblings={rows.length ? rows : undefined} initial={rows.length ? { ...rows[0], amount: rows.reduce((sum, row) => sum + Number(row.amount), 0) } : props.initial} />;
}

function TransactionForm({ book, initial, siblings, pending, arrival, text: shared, onClose, onSaved }: Props) {
  const { calendar, label, toInput, toStorage } = useCurrency(); const { busy, error, run, clear } = useAction(); const ai = useAi();
  const phone = usePhone(); const [reading, setReading] = useState(Boolean(shared)); const [more, setMore] = useState(Boolean((initial ?? pending?.rule)?.tags.length));
  const seed = initial ?? (pending && { ...pending.rule, occurred_on: pending.date }); const fresh = !seed; const { data: rules } = useQuery(loadRecurring); const [repeat, setRepeat] = useState<Frequency | "">(""); const [ruleId] = useState(() => arrival?.id ?? crypto.randomUUID()); const given = seed ?? arrival;
  const [type, setType] = useState<TransactionType>(given?.transaction_type ?? "expense");
  const [amount, setAmount] = useState(given ? toInput(given.amount) : "");
  const [date, setDate] = useState(given?.occurred_on ?? today());
  const [note, setNote] = useState(seed?.note ?? "");
  const [tags, setTags] = useState(seed?.tags ?? []); const [short, setShort] = useState<{ key: string; /** Set when the account itself has too little. */ name?: string; amount: number } | null>(null); const { data: reserve } = useQuery(loadReserve);
  const tagList = useMemo(() => knownTags(book), [book]);
  const [sms, setSms] = useState<{ /** Kept exact: the field may show it rounded. */ amount: number; account: string | null; known: boolean; balance: number | null; date: string } | null>(() => arrival ? { amount: arrival.amount, account: arrival.account, known: Boolean(knownAccount(book, arrival.account)), balance: arrival.balance, date: arrival.occurred_on } : null); const [settle, setSettle] = useState(true);
  // An archived account or category stays selectable only on the transaction that already uses it.
  const accounts = book.accounts.filter((item) => !item.archived_at || item.id === initial?.account_id || item.id === initial?.to_account_id);
  const categoriesOf = (kind: TransactionType) => book.categories.filter((item) => item.category_type === kind && (!item.archived_at || item.id === initial?.category_id));
  const firstOf = (kind: TransactionType) => categoryOptions(categoriesOf(kind))[0]?.value ?? "";
  const [accountId, setAccountId] = useState(seed ? accounts.find((item) => item.id === seed.account_id)?.id ?? "" : knownAccount(book, arrival?.account ?? null)?.id ?? accounts[0]?.id ?? "");
  const [toAccountId, setToAccountId] = useState(seed?.to_account_id ?? "");
  const [categoryId, setCategoryId] = useState(seed ? book.categories.find((item) => item.id === seed.category_id && (initial || !item.archived_at))?.id ?? "" : firstOf(type));
  const [parts, setParts] = useState<Part[]>(() => (siblings ?? []).slice(1).map((row) => ({ id: row.id, categoryId: row.category_id ?? "", amount: toInput(row.amount), exact: Number(row.amount) })));
  const categories = categoriesOf(type); const targets = accounts.filter((item) => item.id !== accountId);

  // What the bank says is left, against what is written here once this one is added. Only on the same day, when nothing newer can explain it.
  const value = toStorage(amount, seed?.amount ?? sms?.amount) || 0; const partOf = (part: Part) => part.amount ? toStorage(part.amount, part.exact) : 0; const rest = value - parts.reduce((sum, part) => sum + partOf(part), 0); const gap = !sms || sms.balance === null || !sms.known || sms.date !== today() || type === "transfer" ? null : correction(book, accountId, sms.balance - (type === "income" ? value : -value));

  function changeType(next: TransactionType) {
    if (next === type) return;
    setType(next); setCategoryId(firstOf(next)); setParts([]);
    if (next === "transfer" && !targets.some((item) => item.id === toAccountId)) setToAccountId(targets[0]?.id ?? "");
  }
  const written = useSettled(note.trim(), 350); const [similar, setSimilar] = useState<{ note: string; type: TransactionType; id: string | null } | null>(null);
  useEffect(() => {
    if (!fresh || type === "transfer" || written.length < 2) return;
    let live = true; loadSimilar(written, type).then((rows) => { if (live) setSimilar({ note: written, type, id: categoryFromHistory(written, type, rows) }); }, () => { /* only a hint: the user can always pick by hand */ });
    return () => { live = false; };
  }, [written, type, fresh]);
  const answered = similar?.note === note.trim() && similar.type === type; const past = answered ? similar.id : null;
  const [guess, setGuess] = useState<{ note: string; id: string } | null>(null);
  // The model is only asked when this user's own history has no answer, and only gets the note and the category names.
  useEffect(() => {
    const text = note.trim(); if (!ai || !fresh || !answered || past || type === "transfer" || text.length < 4) return;
    const control = new AbortController();
    const timer = setTimeout(() => void askAi("guess", { type, note: text }, control.signal).then(({ id }) => {
      if (id && !control.signal.aborted) setGuess({ note: text, id });
    }, () => { /* only a hint */ }), 400);
    return () => { clearTimeout(timer); control.abort(); };
  }, [ai, fresh, answered, past, type, note]);
  const suggested = categories.find((item) => item.id === (past ?? (guess?.note === note.trim() ? guess.id : null)) && item.id !== categoryId);

  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      const value = toStorage(amount, seed?.amount ?? sms?.amount);
      if (!Number.isSafeInteger(value) || value <= 0) throw new UserError("مبلغ را وارد کن.");
      if (!date) throw new UserError("تاریخ را انتخاب کن.");
      if (!accountId) throw new UserError("حساب را انتخاب کن.");
      const transfer = type === "transfer";
      if (transfer && !targets.some((item) => item.id === toAccountId)) throw new UserError("برای انتقال، یک حساب مقصد متفاوت انتخاب کن.");
      if (parts.some((part) => !(partOf(part) > 0))) throw new UserError("مبلغ هر بخش را بنویس، یا آن بخش را بردار.");
      if (parts.length && rest <= 0) throw new UserError("جمع بخش‌ها از کل مبلغ کمتر نیست. چیزی برای دستهٔ اول نمی‌ماند.");
      const values = { transaction_type: type, amount: value, occurred_on: date, account_id: accountId, to_account_id: transfer ? toAccountId : null, category_id: transfer ? null : categoryId || null, note: note.trim(), tags };
      const lacking = type === "income" ? null : balanceAfter(book, accountId, value, initial); const key = `${accountId}/${value}`; const touched = type === "expense" && !lacking && reserve ? fromKept(book, accountId, value, reserve.amount, initial) : 0;
      // Asked once per account and amount; the recorded balance can simply be out of date, so it never blocks for good.
      if ((lacking || touched) && short?.key !== key) { setShort(lacking ? { key, name: accounts.find((item) => item.id === accountId)!.name, amount: lacking.available } : { key, amount: touched }); return; }
      if (pending) await record(pending.rule, [{ ...values, recurring_on: pending.date }]);
      else if (repeat) {
        const { occurred_on, ...shape } = values; const rule: Recurring = { ...shape, id: ruleId, frequency: repeat, calendar_type: calendar, start_on: occurred_on, next_on: occurred_on, end_on: null, auto: true, paused: false };
        if (dueDates(rule, MAX_PAST + 1).length > MAX_PAST) throw new UserError(TOO_OLD);
        // The rule keeps its id between tries, so pressing the button again after a lost connection adds nothing twice.
        await saveRule(rule); await record(rule, [{ ...values, recurring_on: occurred_on }]); await recordDue();
      } else {
        // Every part is a transaction of its own. The first one keeps whatever the others leave.
        const table = createClient().from("transactions"); const split = parts.length ? { split_id: initial?.split_id ?? ruleId } : siblings ? { split_id: null } : {};
        const divide = (id: string, user_id: string) => [{ id, user_id, ...values, ...split, amount: rest }, ...parts.map((part) => ({ id: part.id, user_id, ...values, ...split, category_id: part.categoryId || null, amount: partOf(part) }))];
        const held = initial && waitingOf(initial.id);
        // It never reached the server, so it is changed where it waits.
        if (held) { store(divide(initial.id, held.rows[0].user_id), held.id); void flush(true); }
        else if (initial && (parts.length || siblings)) {
          must(await table.upsert(divide(initial.id, await currentUserId()), { onConflict: "id" }));
          const gone = (siblings ?? []).slice(1).map((row) => row.id).filter((id) => !parts.some((part) => part.id === id)); if (gone.length) must(await createClient().from("transactions").delete().in("id", gone));
        } else if (initial) must(await table.update(values).eq("id", initial.id));
        else {
          // The same id on every try: if the answer got lost under way, pressing again adds nothing twice.
          const user_id = await currentUserId().catch((error) => { const uid = isBusy(error) && owner(); if (uid) return uid; throw error; });
          const rows = divide(ruleId, user_id); if (gap?.row && settle) rows.push({ id: await stableId(`${ruleId}/gap`), user_id, ...gap.row } as typeof rows[number]);
          try { if (navigator.onLine === false) throw new TypeError("Failed to fetch"); must(await table.upsert(rows, { onConflict: "id", ignoreDuplicates: true }).abortSignal(AbortSignal.timeout(12_000))); }
          catch (error) {
            // Nobody should have to write an expense twice because of a bad line. What came from the phone's inbox has to be ticked off there, so it waits for the server.
            if (!isBusy(error) || arrival) throw error; store(rows); showToast({ text: "روی همین دستگاه ماند. وصل که شدی خودش فرستاده می‌شود." }); if (sms?.account) rememberAccount(sms.account, accountId); onSaved(); onClose(); return;
          }
          if (arrival) await settleArrival(arrival.id); if (gap?.opening !== undefined && settle) must(await createClient().from("accounts").update({ opening_balance: gap.opening }).eq("id", accountId));
        }
      }
      if (sms?.account) rememberAccount(sms.account, accountId);
      onSaved(); onClose();
    });
  }
  const remove = () => void run(async () => {
    const held = waitingOf(initial!.id); if (held) { drop(held.id); showToast({ text: "تراکنش حذف شد.", undo: async () => keep(held.rows) }); return onClose(); }
    await removeWithUndo(siblings && siblings.length > 1 ? "همهٔ بخش‌های این خرج حذف شد." : "تراکنش حذف شد.", "transactions", (siblings ?? [initial!]).map((row) => row.id)); onClose(); });

  /** A bank message is read right here. Only an ordinary sentence goes to the AI helper. */
  async function fillFrom(text: string) {
    if (looksLikeBank(text)) {
      const found = parseBankSms(text, today()); const known = knownAccount(book, found.account);
      if (type !== found.type) { setType(found.type); setCategoryId(firstOf(found.type)); setParts([]); }
      setAmount(toInput(found.amount)); setDate(found.date); if (known) setAccountId(known.id); setSms({ amount: found.amount, account: found.account, known: Boolean(known), balance: found.balance, date: found.date }); return;
    }
    if (!ai) throw new UserError("این متن شبیه پیامک بانک نیست. پیامک واریز یا برداشت را کامل بچسبان.");
    const found = await askAi("quick-add", { text }); const list = categoriesOf(found.type);
    setSms(null); setType(found.type); setCategoryId(list.find((item) => item.id === found.category)?.id ?? firstOf(found.type)); setParts([]); setAmount(found.amount); setDate(found.date); setNote(found.note);
  }

  const form = useRef<HTMLFormElement>(null); const children = categories.filter((item) => item.parent_id === mainOf(categoryId, categories)); const main = mainOf(categoryId, categories);
  useGlide(form, [type, parts.length, more, reading, repeat, suggested?.id, children.length, Boolean(short), error].join());
  const wide = !phone; const canSplit = book.extended && type !== "transfer" && !pending && !repeat; const canRepeat = fresh && !arrival && rules && !parts.length;
  const addPart = () => setParts((old) => [...old, { id: crypto.randomUUID(), categoryId: "", amount: "" }]);
  const account = <Field label={type === "transfer" ? "از حساب" : "حساب"}><AppSelect value={accountId} onValueChange={(id) => { setAccountId(id); if (sms) setSms({ ...sms, known: true }); }} options={accounts.map((item) => ({ value: item.id, label: item.name }))} /></Field>;
  const kind = parts.length ? "دستهٔ اول" : "دسته"; const suggestion = suggested && <button type="button" className="suggestion field--wide" onClick={() => setCategoryId(suggested.id)}>دسته را بگذارم «{categoryOptions(categories).find((item) => item.value === suggested.id)?.label}»؟<b>بگذار</b></button>;
  // On a small phone the subcategories would come up behind the button. Not before the keyboard has gone.
  const showSubs = () => setTimeout(() => {
    const list = form.current?.querySelector(".subs"); const footer = form.current?.querySelector(".form__footer"); if (!list || !footer) return;
    const hidden = list.getBoundingClientRect().bottom + 12 - footer.getBoundingClientRect().top; if (hidden > 0) form.current!.closest("dialog")!.scrollBy({ top: hidden, behavior: "smooth" });
  }, 520);
  const category = type === "transfer"
    ? <Field label="به حساب"><AppSelect value={targets.some((item) => item.id === toAccountId) ? toAccountId : ""} onValueChange={setToAccountId} options={targets.map((item) => ({ value: item.id, label: item.name }))} placeholder={targets.length ? undefined : "حساب دیگری نداری"} /></Field>
    : phone ? <CategoryPicker key={type} label={kind} split={parts.length > 0} value={categoryId} onChange={(id) => { setCategoryId(id); showSubs(); }} categories={categories} /> : <Field label={kind}><AppSelect value={categoryId} onValueChange={setCategoryId} options={categoryOptions(categories)} placeholder="بدون دسته" /></Field>;
  const subs = type !== "transfer" && children.length > 0 && <div className="subs field--wide" role="group" aria-label="زیردسته">{[{ id: main, name: "بدون زیردسته" }, ...children].map((item) => <button type="button" className="chip" key={item.id} aria-pressed={item.id === categoryId} onClick={() => setCategoryId(item.id)}>{item.name}</button>)}</div>;
  const split = canSplit && (wide || parts.length > 0) && <div className="split field--wide">
      {parts.length > 0 && <p className={rest <= 0 && value > 0 ? "is-negative" : ""}><span>سهم «{categories.find((item) => item.id === categoryId)?.name ?? NO_CATEGORY}»</span><b><Money amount={Math.max(0, rest)} /></b></p>}
      {parts.map((part, index) => { const change = (next: Partial<Part>) => { clear(); setParts((old) => old.map((item) => item.id === part.id ? { ...item, ...next } : item)); }; return <div key={part.id} className="split__part"><AppSelect aria-label={`دستهٔ بخش ${fa.format(index + 2)}`} value={part.categoryId} onValueChange={(id) => change({ categoryId: id })} options={categoryOptions(categories)} placeholder="بدون دسته" /><AppAmountInput aria-label={`مبلغ بخش ${fa.format(index + 2)} (${label})`} value={part.amount} onValueChange={(text) => change({ amount: text })} placeholder="مبلغ" /><button type="button" className="icon-button" aria-label={`برداشتن بخش ${fa.format(index + 2)}`} onClick={() => { clear(); setParts((old) => old.filter((item) => item.id !== part.id)); }}><Icon name="close" size={16} /></button></div>; })}
      {parts.length < 20 && <button type="button" className="text-link" onClick={addPart}>{parts.length ? "یک دستهٔ دیگر" : "تقسیم بین چند دسته"}</button>}
    </div>;
  // On a phone what is needed every time comes first, and the rest waits behind these.
  const extras = phone && <div className="extras field--wide">
    {fresh && !arrival && !reading && <button type="button" className="chip" onClick={() => setReading(true)}><Icon name={ai ? "sparkle" : "receipt"} size={16} />{ai ? "پیامک یا جمله" : "پیامک بانک"}</button>}
    {!more && <button type="button" className="chip" onClick={() => setMore(true)}><Icon name="tag" size={16} />{canRepeat ? "تکرار و برچسب" : "برچسب"}</button>}
    {canSplit && !parts.length && <button type="button" className="chip" onClick={addPart}><Icon name="budget" size={16} />تقسیم بین چند دسته</button>}
  </div>;

  return <form ref={form} className="form form--entry" onSubmit={submit}>
    {fresh && !arrival && (wide || reading) && <SentenceFill ai={ai} shared={shared} focus={phone && !shared} onFill={fillFrom} />}
    {sms && <p className="message" role="status">از پیامک خوانده شد: {type === "income" ? "واریز" : "برداشت"}، {formatDate(date, calendar)}. {sms.account && !accountFor(sms.account) ? `حساب و دسته را انتخاب کن؛ حساب شمارهٔ …${sms.account.replace(/\d/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)])} برای دفعهٔ بعد یادم می‌ماند.` : "دسته را انتخاب کن."}</p>}
    {gap && <label className="check field--wide"><input type="checkbox" checked={settle} onChange={(event) => setSettle(event.target.checked)} />{gap.row ? <>طبق پیامک، <Money amount={Math.abs(gap.gap)} /> {gap.gap < 0 ? "خرج" : "واریز"} دیگر هم ثبت نشده. یک‌جا ثبتش کن.</> : <>ماندهٔ اول این حساب را هم از روی پیامک بگذار.</>}</label>}
    <Segmented label="نوع تراکنش" value={type} onChange={changeType} options={types} />
    <Field label={`مبلغ (${label})`} wide><AppAmountInput className="input--hero" value={amount} onValueChange={(text) => { clear(); setAmount(text); }} placeholder="۰" required autoFocus={!initial} /></Field>
    {phone && type !== "transfer" ? <>{category}{subs}{suggestion}{split}{account}</> : <>{account}{category}{subs}{split}</>}
    <DateField label="تاریخ" wide={phone && type === "transfer"} value={date} onChange={setDate} />
    <Field label="یادداشت (اختیاری)" wide={phone}><AppInput value={note} maxLength={1000} onChange={(event) => setNote(event.target.value)} /></Field>
    {wide && suggestion}
    {extras}
    {canRepeat && (wide || more || repeat) && <><Field label="تکرار" wide><AppSelect value={repeat || "none"} onValueChange={(value) => setRepeat(value === "none" ? "" : value as Frequency)} options={[{ value: "none", label: "بدون تکرار" }, ...Object.entries(FREQUENCIES).map(([value, label]) => ({ value, label }))]} /></Field>
      {repeat && date && <p className="hint field--wide">نوبت بعدی: {formatDate(nextAfter({ frequency: repeat, calendar_type: calendar, start_on: date }, date), calendar)}. خودش ثبت می‌شود و از صفحهٔ «تکرارشونده‌ها» می‌توانی عوضش کنی.</p>}</>}
    {(wide || more) && <div className="field field--wide"><span>برچسب‌ها (اختیاری)</span><TagInput value={tags} onChange={setTags} known={tagList} /></div>}
    {error && <p className="message is-error" role="alert">{error}</p>}
    {short && !error && <p className="message is-warning" role="alert">{short.name ? <>موجودی «{short.name}» <Money amount={short.amount} /> است و با این تراکنش منفی می‌شود.</> : <>با این خرج، <Money amount={short.amount} /> از پولی که کنار گذاشته‌ای هم خرج می‌شود.</>} اگر مطمئنی، دوباره دکمه را بزن.</p>}
    <footer className="form__footer">{initial && <DeleteButton undoable onDelete={remove} disabled={busy} />}<AppButton disabled={busy}>{busy ? "در حال ذخیره…" : short && !error ? "با این حال ذخیره کن" : initial ? "ذخیره تغییرات" : "ثبت تراکنش"}</AppButton></footer>
  </form>;
}

/** The category in the picker that a chosen one belongs to: itself, unless it is a subcategory. */
const mainOf = (id: string, categories: Category[]) => { const parent = categories.find((item) => item.id === id)?.parent_id; return parent && categories.some((item) => item.id === parent) ? parent : id; };
/** Every main category one tap away; its subcategories follow under it. Two rows that move sideways, so many of them take no more room than a few. */
function CategoryPicker({ label, split, value, onChange, categories }: { label: string; /** The first of several, which has to be said. */ split: boolean; value: string; onChange: (id: string) => void; categories: Category[] }) {
  const strip = useRef<HTMLDivElement>(null); const main = mainOf(value, categories);
  // Also when something else chose it, like a bank message or an old transaction.
  useLayoutEffect(() => { const box = strip.current!; const chosen = box.querySelector<HTMLElement>("[aria-pressed=true]"); if (!chosen) return; const [a, b] = [box.getBoundingClientRect(), chosen.getBoundingClientRect()]; if (b.left < a.left || b.right > a.right) box.scrollLeft += (b.left + b.right - a.left - a.right) / 2; }, [value]);
  return <div className="field field--wide"><span className={split ? undefined : "sr-only"}>{label}</span>{categories.length ? <div ref={strip} className="picker" role="group" aria-label={label}>{treeOf(categories).map(({ item }) => <button key={item.id} type="button" aria-label={item.name} aria-pressed={item.id === main} onClick={() => onChange(item.id)}><Badge icon={categoryIcon(item)} color={swatch(item.color)} /><span>{item.name}</span></button>)}</div> : <p className="hint">هنوز دسته‌ای نساخته‌ای. بدون دسته ثبت می‌شود.</p>}</div>;
}

/** Fills the form from a bank message, or from one sentence if an AI service is connected. It never saves anything itself. */
function SentenceFill({ ai, shared, focus, onFill }: { ai: boolean; shared?: string; /** It was just asked for. */ focus?: boolean; onFill: (text: string) => Promise<void> }) {
  const [text, setText] = useState(shared ?? ""); const { busy, error, run } = useAction();
  const fill = (value: string) => { if (value.trim() && !busy) void run(async () => { await onFill(value.trim()); setText(""); }); };
  const first = useEffectEvent(() => { if (shared) fill(shared); else if (focus) box.current?.focus(); }); const box = useRef<HTMLTextAreaElement>(null); useEffect(() => { const timer = setTimeout(first); return () => clearTimeout(timer); }, []);
  const paste = () => void run(async () => { const copied = await navigator.clipboard.readText().catch(() => { throw new UserError("مرورگر اجازهٔ خواندن نداد. خودت در کادر بچسبان."); }); if (!copied.trim()) throw new UserError("چیزی کپی نکرده‌ای."); setText(copied); await onFill(copied.trim()); setText(""); });
  return <div className="sentence field--wide">
    {/* A text area keeps the lines of a message apart, which an input would join. */}
    <textarea ref={box} className="input" rows={1} aria-label={ai ? "پیامک بانک یا توضیح تراکنش" : "پیامک بانک"} value={text} placeholder={ai ? "پیامک بانک را بچسبان، یا بنویس: دیروز ۱۲۰ هزار تومن ناهار" : "پیامک بانک را اینجا بچسبان"}
      onChange={(event) => { const next = event.target.value; setText(next); if (next.length - text.length > 15 && looksLikeBank(next)) fill(next); }}
      onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); fill(text); } }} />
    <AppButton type="button" variant="soft" icon={ai ? "sparkle" : "receipt"} disabled={busy} onClick={() => text.trim() ? fill(text) : paste()}>{busy ? "در حال خواندن…" : text.trim() ? "پر کن" : "بچسبان"}</AppButton>
    {error && <p className="message is-error" role="alert">{error}</p>}
  </div>;
}
