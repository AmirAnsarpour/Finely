"use client";

import { FormEvent, useEffect, useState, type CSSProperties } from "react";
import { DateField } from "@/components/app-date-picker";
import { useCurrency } from "@/components/currency-provider";
import { Icon } from "@/components/icons";
import { Badge, Card, Dialog, EmptyState, Loading, Money, PageHeader, Progress } from "@/components/panel";
import { AppAmountInput, AppButton, AppColorPicker, AppInput, AppSelect, DeleteButton, Field } from "@/components/ui-controls";
import { today } from "@/lib/dates";
import { must, UserError } from "@/lib/errors";
import { active, categoryOptions, currentUserId, loadBook, loaderFor, swatch } from "@/lib/finance";
import { dataChanged, useAction, useQuery, useSessionState } from "@/lib/hooks";
import { loadExpenses, loadSpaces, settlements, type Member, type Space, type SpaceExpense } from "@/lib/spaces";
import { createClient } from "@/lib/supabase/client";
import { removeWithUndo, showToast } from "@/lib/undo";

const number = new Intl.NumberFormat("fa-IR"); const PAGE = 30;
const call = async (name: string, args: Record<string, unknown>) => must(await createClient().rpc(name, args));
const nameIn = (space: Space, id: string) => { const member = space.members.find((item) => item.id === id); return member?.me ? "تو" : member?.name ?? "عضو قبلی"; };

export function SpacesWorkspace() {
  const { ready, calendar } = useCurrency(); const { data: spaces, error, reload } = useQuery(loadSpaces[calendar]);
  const [{ id }, setChosen] = useSessionState("space", { id: "" }); const [dialog, setDialog] = useState<"new" | "join" | null>(null); const [code, setCode] = useState(""); const space = spaces?.find((item) => item.id === id);
  // An invite link opens this page with the code in the address.
  useEffect(() => {
    const url = new URL(location.href); const invited = url.searchParams.get("join"); if (!invited) return;
    const timer = setTimeout(() => { url.searchParams.delete("join"); history.replaceState(history.state, "", url); setCode(invited); setDialog("join"); }); return () => clearTimeout(timer);
  }, []);
  // The others write here too, so coming back to the page looks for news.
  useEffect(() => { let last = Date.now(); const look = () => { if (document.visibilityState === "visible" && Date.now() - last > 60_000) { last = Date.now(); dataChanged(); } }; document.addEventListener("visibilitychange", look); return () => document.removeEventListener("visibilitychange", look); }, []);
  const close = () => { setDialog(null); setCode(""); };
  const buttons = <><AppButton variant="soft" icon="link" onClick={() => setDialog("join")}>پیوستن با لینک</AppButton><AppButton icon="plus" onClick={() => setDialog("new")}>فضای تازه</AppButton></>;
  return <>
    {space && ready ? <SpaceView key={space.id} space={space} onBack={() => setChosen({ id: "" })} /> : <>
      <PageHeader title="بودجهٔ مشترک" description="خرج‌های مشترک با دوست، هم‌خانه یا شریک">{spaces && ready && spaces.length > 0 && buttons}</PageHeader>
      {spaces === undefined || !ready ? <Loading shape="tiles" error={error} retry={reload} /> : !spaces ? <Card><EmptyState icon="people" title="هنوز فعال نشده"><p>این بخش به به‌روزرسانی پایگاه داده نیاز دارد که هنوز اجرا نشده است.</p></EmptyState></Card> : !spaces.length ? <Card><EmptyState icon="people" title="هنوز فضای مشترکی نداری"><p>برای سفر، خانه یا یک کار مشترک یک فضا بساز و بقیه را با لینک دعوت کن. فقط خرج‌های همان فضا را می‌بینند، نه حساب‌های تو را.</p><div className="option__actions">{buttons}</div></EmptyState></Card> : <div className="tiles">{spaces.map((item) => { const people = item.members.filter((member) => !member.left); const me = people.find((member) => member.me); return <button type="button" key={item.id} className="card tile tile--tint" style={{ "--tint": swatch(item.color) } as CSSProperties} onClick={() => setChosen({ id: item.id })}>
        <span className="tile__head"><Badge icon="people" color={swatch(item.color)} /><strong>{item.name}</strong><small>{number.format(people.length)} نفر</small></span>
        <span className="tile__line"><b><Money amount={item.spent} compact /></b><small>خرج این ماه</small></span>
        {item.monthly_limit && <Progress value={item.spent / item.monthly_limit * 100} color={swatch(item.color)} over={item.spent > item.monthly_limit} />}
        <small className={me && me.net < 0 ? "is-negative" : me && me.net > 0 ? "is-positive" : ""}><Standing net={me?.net ?? 0} /></small></button>; })}</div>}
    </>}
    {dialog === "new" && <SpaceDialog onClose={close} onSaved={(created) => setChosen({ id: created })} />}
    {dialog === "join" && <JoinDialog key={code} code={code} onClose={close} onJoined={(joined) => { setChosen({ id: joined }); close(); }} />}
  </>;
}

const Standing = ({ net }: { net: number }) => net ? <><Money amount={Math.abs(net)} /> {net > 0 ? "طلبکاری" : "بدهکاری"}</> : <>حسابت صاف است</>;

function SpaceView({ space, onBack }: { space: Space; onBack: () => void }) {
  const { formatDate } = useCurrency(); const { busy, error: failure, run } = useAction(); const [limit, setLimit] = useState(PAGE); const [dialog, setDialog] = useState<"edit" | "invite" | "new" | SpaceExpense | null>(null);
  const { data, error, reload } = useQuery(loaderFor(`space/${space.id}/${limit}`, () => loadExpenses(space.id, limit)), { keep: true });
  const people = space.members.filter((member) => !member.left); const me = people.find((member) => member.me)!; const payments = settlements(space.members); const color = swatch(space.color);
  const settle = (payment: (typeof payments)[number]) => void run(async () => {
    const db = createClient(); const row = must(await db.from("space_expenses").insert({ space_id: space.id, kind: "settlement", paid_by: payment.from, split: [payment.to], amount: payment.amount, occurred_on: today(), note: "" }).select("id").single())!; dataChanged();
    showToast({ text: "تسویه ثبت شد.", undo: async () => { must(await db.from("space_expenses").delete().eq("id", row.id)); dataChanged(); } });
  });
  const canEdit = (row: SpaceExpense) => me.owner || row.created_by === me.id;
  const end = (member: Member) => void run(async () => { await call("finely_end_membership", { p_member: member.id }); dataChanged(); if (member.me) onBack(); });
  return <>
    <PageHeader title={space.name} description={people.map((member) => member.me ? "تو" : member.name).join("، ")}><AppButton variant="ghost" icon="previous" onClick={onBack}>همهٔ فضاها</AppButton>{me.owner && <><AppButton variant="soft" icon="link" onClick={() => setDialog("invite")}>دعوت</AppButton><AppButton variant="ghost" icon="settings" onClick={() => setDialog("edit")}>ویرایش</AppButton></>}<AppButton icon="plus" onClick={() => setDialog("new")}>خرج تازه</AppButton></PageHeader>
    <section className="hero-card"><div><span>خرج این ماه</span><strong><Money amount={space.spent} /></strong></div><dl>{space.monthly_limit && <div><dt>{space.spent > space.monthly_limit ? "بیشتر از سقف" : "مانده تا سقف"}</dt><dd><Money amount={Math.abs(space.monthly_limit - space.spent)} compact /></dd></div>}<div><dt>وضعیت تو</dt><dd><Standing net={me.net} /></dd></div></dl></section>
    {failure && <p className="message is-error" role="alert">{failure}</p>}
    <div className="overview"><div className="overview__main">
      <Card title="خرج‌ها" className="card--list">
        {!data ? <Loading shape="rows" error={error} retry={reload} /> : !data.rows.length ? <EmptyState icon="receipt" title="هنوز خرجی ثبت نشده"><p>هر کس خرجی کرد ثبتش کند؛ سهم بقیه خودش حساب می‌شود.</p></EmptyState> : data.rows.map((row) => {
          const settled = row.kind === "settlement"; const share = row.split.includes(me.id) ? Math.floor(row.amount / row.split.length) : 0;
          const content = <><Badge icon={settled ? "check" : "receipt"} color={settled ? "#008a17" : color} /><span className="row__text"><strong>{settled ? `${nameIn(space, row.paid_by)} به ${nameIn(space, row.split[0])} داد` : row.note || "خرج مشترک"}</strong><small>{settled ? "تسویه" : `${nameIn(space, row.paid_by)} حساب کرد`} · {formatDate(row.occurred_on)}</small></span><span className="row__end"><b><Money amount={row.amount} /></b>{!settled && <small>{share ? <>سهم تو <Money amount={share} compact /></> : "بدون سهم تو"}</small>}</span></>;
          return canEdit(row) ? <button type="button" className="row row--button" key={row.id} onClick={() => setDialog(row)}>{content}</button> : <div className="row" key={row.id}>{content}</div>; })}
        {data && data.rows.length < data.count && <div className="more"><AppButton variant="soft" onClick={() => setLimit(limit + PAGE)}>نمایش بیشتر</AppButton></div>}
      </Card>
    </div><div className="overview__side">
      <Card title="برای تسویه" className="card--list">{payments.length ? payments.map((payment) => <div className="row" key={`${payment.from}/${payment.to}`}><span className="row__text"><strong>{nameIn(space, payment.from)} ← {nameIn(space, payment.to)}</strong><small><Money amount={payment.amount} /></small></span><AppButton variant="soft" disabled={busy} aria-label={`تسویهٔ ${nameIn(space, payment.from)} با ${nameIn(space, payment.to)}`} onClick={() => settle(payment)}>داده شد</AppButton></div>) : <p className="hint">حساب همه با هم صاف است.</p>}</Card>
      <Card title="اعضا" className="card--list">{space.members.filter((member) => !member.left || member.net).map((member) => <div className="row row--slim" key={member.id}><span className="avatar">{member.name.slice(0, 1)}</span><span className="row__text"><strong>{member.name}{member.me ? " (تو)" : ""}</strong><small className={member.net < 0 ? "is-negative" : member.net > 0 ? "is-positive" : ""}>{member.left ? "رفته · " : member.owner ? "سازنده · " : ""}{member.net ? <><Money amount={Math.abs(member.net)} compact /> {member.net > 0 ? "طلبکار" : "بدهکار"}</> : "صاف"}</small></span>{!member.left && (member.me ? people.length > 1 : me.owner) && <DeleteButton disabled={busy} label={member.me ? "خروج" : "حذف"} confirmLabel={member.net ? "تسویه نشده! مطمئنی؟" : "مطمئنی؟"} onDelete={() => end(member)} />}</div>)}</Card>
    </div></div>
    {dialog === "invite" && <InviteDialog space={space} onClose={() => setDialog(null)} />}
    {dialog === "edit" && <SpaceDialog initial={space} onClose={() => setDialog(null)} onRemoved={onBack} />}
    {dialog && typeof dialog !== "string" && <ExpenseDialog key={dialog.id} space={space} me={me} initial={dialog} onClose={() => setDialog(null)} />}
    {dialog === "new" && <ExpenseDialog space={space} me={me} onClose={() => setDialog(null)} />}
  </>;
}

function SpaceDialog({ initial, onClose, onSaved, onRemoved }: { initial?: Space; onClose: () => void; onSaved?: (id: string) => void; onRemoved?: () => void }) {
  const { label, toInput, toStorage } = useCurrency(); const { busy, error, run } = useAction(); const [name, setName] = useState(initial?.name ?? ""); const [limit, setLimit] = useState(initial?.monthly_limit ? toInput(initial.monthly_limit) : ""); const [color, setColor] = useState(initial ? swatch(initial.color) : "#6a4ce2");
  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      if (!name.trim()) throw new UserError("اسم فضا را بنویس."); const monthly_limit = toStorage(limit, initial?.monthly_limit ?? undefined) || null;
      if (initial) must(await createClient().from("spaces").update({ name: name.trim(), color, monthly_limit }).eq("id", initial.id)); else onSaved!(await call("finely_create_space", { p_name: name.trim(), p_color: color, p_monthly_limit: monthly_limit }) as string);
      dataChanged(); onClose();
    });
  }
  return <Dialog title={initial ? "ویرایش فضا" : "فضای مشترک تازه"} onClose={onClose}><form className="form" onSubmit={submit}>
    <Field label="اسم فضا" wide><AppInput value={name} maxLength={80} required autoFocus={!initial} placeholder="مثلاً سفر شمال، خانه، مغازه" onChange={(event) => setName(event.target.value)} /></Field>
    <Field label={`سقف خرج ماهانه (${label}، اختیاری)`} wide><AppAmountInput value={limit} onValueChange={setLimit} placeholder="بدون سقف" /></Field>
    <div className="field field--wide"><span>رنگ</span><AppColorPicker value={color} onValueChange={setColor} /></div>
    {error && <p className="message is-error" role="alert">{error}</p>}
    <footer className="form__footer">{initial && <DeleteButton disabled={busy} label="حذف فضا" confirmLabel="برای همهٔ اعضا پاک شود؟" onDelete={() => void run(async () => { must(await createClient().from("spaces").delete().eq("id", initial.id)); dataChanged(); onRemoved!(); onClose(); })} />}<AppButton disabled={busy}>{busy ? "در حال ذخیره…" : initial ? "ذخیره" : "بساز"}</AppButton></footer>
  </form></Dialog>;
}

function InviteDialog({ space, onClose }: { space: Space; onClose: () => void }) {
  const { busy, error, run } = useAction(); const [link, setLink] = useState(""); const [copied, setCopied] = useState(false);
  const make = () => void run(async () => { setCopied(false); setLink(`${location.origin}/app/spaces?join=${await call("finely_invite_to_space", { p_space: space.id })}`); });
  const copy = () => void run(async () => { try { await navigator.clipboard.writeText(link); setCopied(true); } catch { throw new UserError("کپی نشد. لینک را خودت انتخاب و کپی کن."); } });
  return <Dialog title={`دعوت به «${space.name}»`} onClose={onClose}><div className="form">
    <p className="hint field--wide">هر کس لینک را داشته باشد تا ۷ روز می‌تواند عضو شود و خرج‌های این فضا را ببیند. حساب‌ها و تراکنش‌های خودت را نمی‌بیند. لینک تازه، لینک قبلی را باطل می‌کند.</p>
    {link && <Field label="لینک دعوت" wide><AppInput readOnly dir="ltr" value={link} onFocus={(event) => event.target.select()} /></Field>}
    {error && <p className="message is-error" role="alert">{error}</p>}
    <footer className="form__footer">{!link ? <AppButton type="button" icon="link" disabled={busy} onClick={make}>ساخت لینک</AppButton> : <>{typeof navigator.share === "function" && <AppButton type="button" variant="soft" icon="send" onClick={() => void navigator.share({ title: `دعوت به ${space.name} در Finely`, url: link }).catch(() => { /* closed by the user */ })}>فرستادن</AppButton>}<AppButton type="button" icon={copied ? "check" : "link"} disabled={busy} onClick={copy}>{copied ? "کپی شد" : "کپی لینک"}</AppButton></>}</footer>
  </div></Dialog>;
}

type Preview = { id: string; name: string; members: number; joined: boolean };
/** Shows what the invite is for before anyone joins. */
function JoinDialog({ code: given, onClose, onJoined }: { code: string; onClose: () => void; onJoined: (id: string) => void }) {
  const { busy, error, run } = useAction(); const [text, setText] = useState(given); const [preview, setPreview] = useState<Preview | null>(null); const code = text.match(/[0-9a-f]{32}/)?.[0] ?? "";
  const look = (value: string) => run(async () => { const found = value && await call("finely_preview_invite", { p_code: value }) as Preview | null; if (!found) throw new UserError("این دعوت تمام شده یا عوض شده است. از کسی که فرستاده لینک تازه بگیر."); setPreview(found); });
  useEffect(() => { if (!given) return; const timer = setTimeout(() => void look(given.match(/[0-9a-f]{32}/)?.[0] ?? "")); return () => clearTimeout(timer); }, [given]); // eslint-disable-line react-hooks/exhaustive-deps
  const join = () => void run(async () => { const id = preview!.joined ? preview!.id : await call("finely_join_space", { p_code: code }) as string; dataChanged(); onJoined(id); });
  return <Dialog title="پیوستن به فضای مشترک" onClose={onClose}><form className="form" onSubmit={(event) => { event.preventDefault(); if (preview) join(); else void look(code); }}>
    {preview ? <><div className="preview field--wide"><Badge icon="people" color="var(--accent)" /><span className="row__text"><strong>{preview.name}</strong><small>{number.format(preview.members)} عضو</small></span></div><p className="hint field--wide">{preview.joined ? "از قبل عضو این فضا هستی." : "اعضا اسمت و خرج‌هایی را که در این فضا ثبت می‌کنی می‌بینند. بقیهٔ اطلاعاتت خصوصی می‌ماند."}</p></> : <Field label="لینک دعوت" wide><AppInput dir="ltr" value={text} required autoFocus onChange={(event) => setText(event.target.value)} /></Field>}
    {error && <p className="message is-error" role="alert">{error}</p>}
    <footer className="form__footer"><AppButton disabled={busy}>{busy ? "صبر کن…" : !preview ? "بررسی" : preview.joined ? "باز کن" : "عضو می‌شوم"}</AppButton></footer>
  </form></Dialog>;
}

function ExpenseDialog({ space, me, initial, onClose }: { space: Space; me: Member; initial?: SpaceExpense; onClose: () => void }) {
  const { calendar, label, toInput, toStorage } = useCurrency(); const { data: book } = useQuery(loadBook[calendar]); const { busy, error, run } = useAction();
  const people = space.members.filter((member) => !member.left || initial?.split.includes(member.id) || initial?.paid_by === member.id); const settled = initial?.kind === "settlement";
  const [amount, setAmount] = useState(initial ? toInput(initial.amount) : ""); const [note, setNote] = useState(initial?.note ?? ""); const [date, setDate] = useState(initial?.occurred_on ?? today()); const [payer, setPayer] = useState(initial?.paid_by ?? me.id); const [split, setSplit] = useState(() => new Set(initial?.split ?? people.map((member) => member.id)));
  const [own, setOwn] = useState("none"); const [category, setCategory] = useState(""); const accounts = active(book?.accounts ?? []); const categories = active(book?.categories ?? []).filter((item) => item.category_type === "expense"); const each = split.size ? Math.floor(toStorage(amount) / split.size) : 0;
  // Each save writes the shared expense once and the own transaction once, however often a lost connection makes the user press.
  const [ids] = useState(() => ({ expense: initial?.id ?? crypto.randomUUID(), own: crypto.randomUUID() }));
  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      const value = toStorage(amount, initial?.amount); if (!Number.isSafeInteger(value) || value <= 0) throw new UserError("مبلغ را وارد کن."); if (!split.size) throw new UserError("حداقل یک نفر باید سهم داشته باشد."); if (!date) throw new UserError("تاریخ را انتخاب کن.");
      const values = { paid_by: payer, split: people.map((member) => member.id).filter((id) => split.has(id)), amount: value, occurred_on: date, note: note.trim() }; const db = createClient();
      if (initial) must(await db.from("space_expenses").update(values).eq("id", initial.id));
      else {
        const saved = await db.from("space_expenses").insert({ id: ids.expense, space_id: space.id, ...values }); if (saved.error?.code !== "23505") must(saved);
        if (payer === me.id && own !== "none") { const copy = await db.from("transactions").insert({ id: ids.own, user_id: await currentUserId(), transaction_type: "expense", amount: value, occurred_on: date, account_id: own, category_id: category || null, note: note.trim() || space.name, tags: [space.name.replace(/[,،]/g, " ").slice(0, 40)] }); if (copy.error?.code !== "23505") must(copy); }
      }
      dataChanged(); onClose();
    });
  }
  const remove = () => void run(async () => { await removeWithUndo(settled ? "تسویه حذف شد." : "خرج مشترک حذف شد.", "space_expenses", [initial!.id]); onClose(); });
  return <Dialog title={settled ? "تسویه" : initial ? "ویرایش خرج" : "خرج مشترک تازه"} onClose={onClose}><form className="form" onSubmit={submit}>
    <Field label={`مبلغ (${label})`} wide><AppAmountInput className="input--hero" value={amount} onValueChange={setAmount} placeholder="۰" required autoFocus={!initial} /></Field>
    {settled ? <p className="hint field--wide">{nameIn(space, initial.paid_by)} این پول را به {nameIn(space, initial.split[0])} داده است.</p> : <>
      <Field label="برای چی؟" wide><AppInput value={note} maxLength={1000} placeholder="مثلاً شام" onChange={(event) => setNote(event.target.value)} /></Field>
      <Field label="کی حساب کرد؟"><AppSelect value={payer} onValueChange={setPayer} options={people.map((member) => ({ value: member.id, label: member.me ? "خودم" : member.name }))} /></Field></>}
    <DateField label="تاریخ" wide={settled} value={date} onChange={setDate} />
    {!settled && <div className="field field--wide"><span>بین کی تقسیم شود؟{each > 0 && <> هر نفر <Money amount={each} compact /></>}</span><div className="picks">{people.map((member) => <button type="button" key={member.id} className="chip" aria-pressed={split.has(member.id)} onClick={() => setSplit((old) => { const next = new Set(old); if (!next.delete(member.id)) next.add(member.id); return next; })}>{split.has(member.id) && <Icon name="check" size={13} />}{member.me ? "خودم" : member.name}</button>)}</div></div>}
    {!initial && payer === me.id && accounts.length > 0 && <Field label="در تراکنش‌های خودم هم ثبت شود؟" wide={own === "none"}><AppSelect value={own} onValueChange={setOwn} options={[{ value: "none", label: "نه" }, ...accounts.map((item) => ({ value: item.id, label: `بله، از «${item.name}»` }))]} /></Field>}
    {!initial && payer === me.id && own !== "none" && <Field label="دسته"><AppSelect value={category} onValueChange={setCategory} placeholder="بدون دسته" options={categoryOptions(categories)} /></Field>}
    {error && <p className="message is-error" role="alert">{error}</p>}
    <footer className="form__footer">{initial && <DeleteButton undoable disabled={busy} onDelete={remove} />}<AppButton disabled={busy}>{busy ? "در حال ذخیره…" : initial ? "ذخیره" : "ثبت خرج"}</AppButton></footer>
  </form></Dialog>;
}
