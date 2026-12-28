"use client";

import { FormEvent, useState } from "react";
import { DateField } from "@/components/app-date-picker";
import { useCurrency } from "@/components/currency-provider";
import { Badge, Card, Dialog, EmptyState, Loading, Money, PageHeader } from "@/components/panel";
import { AppAmountInput, AppButton, AppColorPicker, AppInput, AppSelect, DeleteButton, Field, Segmented } from "@/components/ui-controls";
import { today } from "@/lib/dates";
import { must, UserError } from "@/lib/errors";
import { currentUserId, perCalendar, readBook, swatch, type Account } from "@/lib/finance";
import { dataChanged, useAction, useQuery } from "@/lib/hooks";
import { loadPeople, netOf, openDues, type Entry, type Person } from "@/lib/people";
import { dueState } from "@/lib/plans";
import { createClient } from "@/lib/supabase/client";
import { removeWithUndo } from "@/lib/undo";

const loadPage = perCalendar(async (calendar) => { const [people, book] = await Promise.all([loadPeople(), readBook(calendar)]); return { people, accounts: book.accounts }; });
type Editing = { person: Person; entry?: Entry; /** Filled in with what is left. */ settle?: boolean };

export function PeopleWorkspace() {
  const { ready, calendar } = useCurrency(); const { data, error, reload } = useQuery(loadPage[calendar]); const people = data?.people ?? [];
  const [naming, setNaming] = useState<Person | "new" | null>(null); const [openId, setOpen] = useState<string | null>(null); const [editing, setEditing] = useState<Editing | null>(null); const open = people.find((person) => person.id === openId);
  const nets = people.map((person) => ({ person, net: netOf(person) })).sort((a, b) => Math.abs(b.net) - Math.abs(a.net)); const sum = (sign: number) => nets.reduce((total, { net }) => net * sign > 0 ? total + net * sign : total, 0);
  return <>
    <PageHeader title="طلب و بدهی" description="کی به کی چقدر بدهکار است">{(!data || data.people) && <AppButton icon="plus" disabled={!ready || !data} onClick={() => setNaming("new")}>شخص تازه</AppButton>}</PageHeader>
    {!data || !ready ? <Loading shape="hero-list" error={error} retry={reload} /> : !data.people ? <Card><EmptyState icon="debt" title="هنوز فعال نشده"><p>این بخش به به‌روزرسانی پایگاه داده نیاز دارد که هنوز اجرا نشده است.</p></EmptyState></Card> : !people.length ? <Card><EmptyState icon="debt" title="حسابت با همه صاف است"><p>اگر به کسی قرض دادی یا از او گرفتی، اسمش را اضافه کن تا هیچ‌کدام یادتان نرود.</p><AppButton icon="plus" onClick={() => setNaming("new")}>شخص تازه</AppButton></EmptyState></Card> : <>
      <section className="hero-card"><div><span>طلب تو از دیگران</span><strong><Money amount={sum(1)} /></strong></div><dl><div><dt>بدهی تو</dt><dd><Money amount={sum(-1)} compact /></dd></div></dl></section>
      <Card className="card--list" title="آدم‌ها">{nets.map(({ person, net }) => { const [due] = openDues(person).sort((a, b) => a.due.localeCompare(b.due)); const state = due && dueState(due.due); return <button type="button" className="row row--button" key={person.id} onClick={() => setOpen(person.id)}><Badge icon="user" color={swatch(person.color)} /><span className="row__text"><strong>{person.name}</strong><small className={state?.state === "late" ? "is-negative" : state?.state === "soon" ? "is-warning" : ""}>{net > 0 ? "به تو بدهکار است" : net < 0 ? "به او بدهکاری" : "تسویه"}{state && ` · سررسید ${state.text}`}</small></span><b className={net > 0 ? "is-positive" : net ? "" : "is-muted"}><Money amount={Math.abs(net)} /></b></button>; })}</Card>
    </>}
    {naming && <PersonDialog key={naming === "new" ? "new" : naming.id} initial={naming === "new" ? undefined : naming} onClose={() => setNaming(null)} onSaved={(id) => { if (naming === "new") setOpen(id); }} onRemoved={() => setOpen(null)} />}
    {open && data && !naming && !editing && <PersonHistory person={open} onClose={() => setOpen(null)} onEdit={() => setNaming(open)} onEntry={(entry, settle) => setEditing({ person: open, entry, settle })} />}
    {editing && data && <EntryDialog {...editing} accounts={data.accounts} onClose={() => setEditing(null)} />}
  </>;
}

function PersonDialog({ initial, onClose, onSaved, onRemoved }: { initial?: Person; onClose: () => void; onSaved: (id: string) => void; onRemoved: () => void }) {
  const { busy, error, run } = useAction(); const [name, setName] = useState(initial?.name ?? ""); const [note, setNote] = useState(initial?.note ?? ""); const [color, setColor] = useState(initial ? swatch(initial.color) : "#257de0");
  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      if (!name.trim()) throw new UserError("اسمش را بنویس."); const values = { name: name.trim(), note: note.trim(), color }; const db = createClient();
      const { id } = must(initial ? await db.from("people").update(values).eq("id", initial.id).select("id").single() : await db.from("people").insert({ user_id: await currentUserId(), ...values }).select("id").single())!;
      dataChanged(); onSaved(id); onClose();
    });
  }
  const remove = () => void run(async () => { await removeWithUndo(`«${initial!.name}» و سابقه‌اش حذف شد.`, "people", [initial!.id], [{ table: "person_entries", column: "person_id" }]); onRemoved(); onClose(); });
  return <Dialog title={initial ? "ویرایش شخص" : "شخص تازه"} onClose={onClose}><form className="form" onSubmit={submit}>
    <Field label="اسم" wide><AppInput value={name} maxLength={80} required autoFocus={!initial} onChange={(event) => setName(event.target.value)} /></Field>
    <Field label="یادداشت (اختیاری)" wide><AppInput value={note} maxLength={1000} placeholder="مثلاً شماره کارت" onChange={(event) => setNote(event.target.value)} /></Field>
    <div className="field field--wide"><span>رنگ</span><AppColorPicker value={color} onValueChange={setColor} /></div>
    {error && <p className="message is-error" role="alert">{error}</p>}
    <footer className="form__footer">{initial && <DeleteButton undoable onDelete={remove} disabled={busy} label="حذف شخص" />}<AppButton disabled={busy}>{busy ? "در حال ذخیره…" : initial ? "ذخیره" : "بعدی"}</AppButton></footer>
  </form></Dialog>;
}

const says = (entry: Entry) => entry.note || (entry.direction === "gave" ? "دادم" : "گرفتم");
function PersonHistory({ person, onClose, onEdit, onEntry }: { person: Person; onClose: () => void; onEdit: () => void; onEntry: (entry?: Entry, settle?: boolean) => void }) {
  const { formatDate } = useCurrency(); const net = netOf(person); const entries = [...person.person_entries].sort((a, b) => b.occurred_on.localeCompare(a.occurred_on) || b.created_at.localeCompare(a.created_at)); const open = new Set(openDues(person).map((item) => item.due));
  return <Dialog title={person.name} onClose={onClose}>
    <div className="preview"><Badge icon="user" color={swatch(person.color)} /><span className="row__text"><strong>{net > 0 ? `${person.name} به تو بدهکار است` : net < 0 ? `تو به ${person.name} بدهکاری` : "حسابتان صاف است"}</strong>{person.note && <small>{person.note}</small>}</span>{net !== 0 && <b><Money amount={Math.abs(net)} /></b>}</div>
    {entries.length > 0 && <><h3 className="section-label">سابقه</h3><div className="history">{entries.map((entry) => <button type="button" className="row row--slim row--button" key={entry.id} onClick={() => onEntry(entry)}><span className="row__text"><strong>{says(entry)}</strong><small>{formatDate(entry.occurred_on)}{entry.due_on && open.has(entry.due_on) ? ` · سررسید ${formatDate(entry.due_on)}` : ""}</small></span><b className={entry.direction === "gave" ? "" : "is-positive"}><Money amount={entry.amount} sign={entry.direction === "gave" ? "−" : "+"} /></b></button>)}</div></>}
    <footer className="form__footer"><AppButton type="button" variant="ghost" className="form__aside" onClick={onEdit}>ویرایش شخص</AppButton>{net !== 0 && <AppButton type="button" variant="soft" onClick={() => onEntry(undefined, true)}>تسویه</AppButton>}<AppButton type="button" icon="plus" onClick={() => onEntry()}>ثبت تازه</AppButton></footer>
  </Dialog>;
}

function EntryDialog({ person, entry, settle, accounts, onClose }: Editing & { accounts: Account[]; onClose: () => void }) {
  const { label, toInput, toStorage } = useCurrency(); const { busy, error, run } = useAction(); const net = netOf(person); const left = Math.abs(net);
  const [direction, setDirection] = useState<Entry["direction"]>(entry?.direction ?? (settle && net > 0 ? "got" : "gave")); const [amount, setAmount] = useState(entry ? toInput(entry.amount) : settle ? toInput(left) : ""); const [date, setDate] = useState(entry?.occurred_on ?? today()); const [due, setDue] = useState(entry?.due_on ?? ""); const [note, setNote] = useState(entry?.note ?? (settle ? "تسویه" : "")); const [accountId, setAccountId] = useState(entry?.account_id ?? "none");
  // Paying back is a movement against what is owed, so it needs no date to be paid by.
  const back = settle || (net > 0 ? direction === "got" : net < 0 && direction === "gave"); const usable = accounts.filter((item) => !item.archived_at || item.id === entry?.account_id);
  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      const value = toStorage(amount, entry?.amount ?? (settle ? left : undefined)); if (!Number.isSafeInteger(value) || value <= 0) throw new UserError("مبلغ را وارد کن."); if (!date) throw new UserError("تاریخ را انتخاب کن.");
      if (due && due < date) throw new UserError("سررسید باید بعد از تاریخ باشد.");
      const values = { direction, amount: value, occurred_on: date, due_on: due || null, note: note.trim(), account_id: accountId === "none" ? null : accountId }; const table = createClient().from("person_entries");
      must(entry ? await table.update(values).eq("id", entry.id) : await table.insert({ user_id: await currentUserId(), person_id: person.id, ...values })); dataChanged(); onClose();
    });
  }
  return <Dialog title={settle ? `تسویه با ${person.name}` : entry ? "ویرایش" : `ثبت برای ${person.name}`} onClose={onClose}><form className="form" onSubmit={submit}>
    {!settle && <Segmented label="جهت پول" value={direction} onChange={setDirection} options={[["gave", net < 0 ? "پس دادم" : "قرض دادم"], ["got", net > 0 ? "پس گرفتم" : "قرض گرفتم"]]} />}
    <Field label={`مبلغ (${label})`} wide><AppAmountInput className="input--hero" value={amount} onValueChange={setAmount} placeholder="۰" required autoFocus={!entry} /></Field>
    {settle && <p className="hint field--wide">کل مانده <Money amount={left} /> است. اگر تکه‌تکه تسویه می‌کنید، فقط مبلغ همین بار را بنویس.</p>}
    <DateField label="تاریخ" wide={Boolean(back && !due)} value={date} onChange={setDate} />
    {(!back || due) && <DateField label="تا کی؟ (اختیاری)" optional value={due} onChange={setDue} />}
    <Field label="حساب" wide><AppSelect value={accountId} onValueChange={setAccountId} options={[{ value: "none", label: "روی حسابی اثر نگذارد" }, ...usable.map((item) => ({ value: item.id, label: direction === "gave" ? `از «${item.name}» کم شود` : `به «${item.name}» اضافه شود` }))]} /></Field>
    <Field label="یادداشت (اختیاری)" wide><AppInput value={note} maxLength={1000} onChange={(event) => setNote(event.target.value)} /></Field>
    {error && <p className="message is-error" role="alert">{error}</p>}
    <footer className="form__footer">{entry && <DeleteButton undoable disabled={busy} onDelete={() => void run(async () => { await removeWithUndo("مورد حذف شد.", "person_entries", [entry.id]); onClose(); })} />}<AppButton disabled={busy}>{busy ? "در حال ذخیره…" : settle ? "ثبت تسویه" : "ذخیره"}</AppButton></footer>
  </form></Dialog>;
}
