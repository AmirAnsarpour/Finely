"use client";

import { FormEvent, useState } from "react";
import { DateField } from "@/components/app-date-picker";
import { useCurrency } from "@/components/currency-provider";
import { mask } from "@/lib/privacy";
import { Badge, Card, CountUp, Dialog, EmptyState, Loading, Money, PageHeader } from "@/components/panel";
import { AppAmountInput, AppButton, AppInput, AppQuantityInput, AppSelect, DeleteButton, Field, Segmented } from "@/components/ui-controls";
import { createClient } from "@/lib/supabase/client";
import { must, UserError } from "@/lib/errors";
import { currentUserId } from "@/lib/finance";
import { ASSET_TYPES, assetBadge, ASSETS, holding, loadInvestments, loadQuote, unitPrice, type Investment } from "@/lib/investments";
import { removeWithUndo } from "@/lib/undo";
import { useAction, useQuery, useSessionState } from "@/lib/hooks";
import { today } from "@/lib/dates";

const quantityFormat = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 8 }); const percent = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 1 });
const unitOf = (code: string) => ASSETS.find((item) => item.code === code)?.unit ?? "واحد";

const usdtFormat = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 2 });
function Usdt({ amount, sign }: { amount: number; sign?: boolean }) { const { hidden } = useCurrency(); const text = usdtFormat.format(Math.abs(amount)); return <span className={`money${hidden ? " is-hidden" : ""}`} {...(hidden ? { role: "img", "aria-label": "مبلغ پنهان" } : {})}><bdi aria-hidden={hidden || undefined} dir="ltr">{amount < 0 ? "−" : sign ? "+" : ""}{hidden ? mask(text) : text}</bdi> <small>تتر</small></span>; }

export function InvestmentsWorkspace() {
  const { data, error, reload } = useQuery(loadInvestments); const { data: quote } = useQuery(loadQuote); const prices = quote === undefined ? undefined : quote?.prices ?? {}; const { ready, label } = useCurrency(); const [{ unit }, setUnit] = useSessionState("investment-unit", { unit: "money" as "money" | "usdt" });
  const [adding, setAdding] = useState<string | null>(null); const [selected, setSelected] = useState<string | null>(null);
  const items = (data ?? []).map((item) => { const held = holding(item.investment_transactions); const price = prices ? unitPrice(item.asset_code, prices) : null; return { item, ...held, price, value: price === null ? null : price * held.quantity }; });
  const priced = items.filter((entry) => entry.value !== null); const value = priced.reduce((sum, entry) => sum + entry.value!, 0); const cost = priced.reduce((sum, entry) => sum + entry.cost, 0); const unpriced = items.filter((entry) => entry.value === null && entry.quantity > 0);
  const open = data?.find((item) => item.id === selected);
  const inUsdt = unit === "usdt" && Boolean(prices?.usdt);
  // Cost is shown at today's USDT price too: what USDT cost on the day of each purchase is not recorded.
  const worth = (amount: number, compact?: boolean, sign?: boolean) => inUsdt ? <Usdt amount={amount / prices!.usdt} sign={sign} /> : <Money amount={amount} compact={compact} sign={sign ? amount >= 0 ? "+" : "−" : undefined} />;
  return <>
    <PageHeader title="سرمایه‌گذاری" description="طلا، رمزارز و ارزهایت با سود و زیان امروز">{prices?.usdt && <Segmented label="واحد نمایش" value={unit} onChange={(value) => setUnit({ unit: value })} options={[["money", label], ["usdt", "تتر"]]} />}<AppButton icon="plus" disabled={!ready || !data} onClick={() => setAdding("")}>خرید یا فروش</AppButton></PageHeader>
    {quote?.old && <p className="message is-warning" role="status">منبع قیمت الان جواب نمی‌دهد. این قیمت‌ها برای {new Intl.DateTimeFormat("fa-IR", { dateStyle: "long", timeStyle: "short" }).format(quote.at)} است.</p>}
    {!data || !ready ? <Loading shape="hero-list" error={error} retry={reload} /> : !items.length ? <Card><EmptyState icon="trend" title="هنوز دارایی ثبت نکرده‌ای"><p>اولین خرید طلا، ارز یا رمزارزت را وارد کن تا ارزش و بازدهش را ببینی.</p></EmptyState></Card> : <>
      <section className="hero-card"><div><span>ارزش امروز{unpriced.length > 0 && " (دارایی‌های دارای قیمت)"}</span><strong>{!priced.length ? "—" : inUsdt ? worth(value) : <CountUp amount={value} />}</strong></div><dl><div><dt>هزینهٔ خرید</dt><dd>{worth(cost, true)}</dd></div><div><dt>سود یا زیان</dt><dd>{cost ? <>{worth(value - cost, true, true)} ({percent.format(Math.abs(value - cost) / cost * 100)}٪)</> : "—"}</dd></div></dl></section>
      <Card title="دارایی‌ها" className="card--list">{items.map(({ item, quantity, cost: paid, value: now }) => <button type="button" className="row row--button" key={item.id} onClick={() => setSelected(item.id)}>
        <Badge {...assetBadge(item)} />
        <span className="row__text"><strong>{item.asset_name}</strong><small>{quantityFormat.format(quantity)} {unitOf(item.asset_code)} · {ASSET_TYPES[item.asset_type]}</small></span>
        <span className="row__end"><b>{worth(now ?? paid)}</b><small className={now === null ? "" : now >= paid ? "is-positive" : "is-negative"}>{now === null ? prices ? "هزینهٔ خرید؛ قیمت زنده ندارد" : "در حال دریافت قیمت…" : paid ? `${now >= paid ? "سود" : "زیان"} ${percent.format(Math.abs(now - paid) / paid * 100)}٪` : ""}</small></span>
      </button>)}</Card>
      <p className="hint">قیمت‌ها از بازار نوبیتکس و تقریبی‌اند. ارزش طلا از قیمت جهانی حساب می‌شود و حباب سکه در آن نیست.</p></>}
    {data && adding !== null && <TradeDialog investments={data} initialCode={adding} onClose={() => setAdding(null)} onSaved={reload} />}
    {open && <HistoryDialog item={open} onClose={() => setSelected(null)} onSaved={reload} onTrade={() => { setSelected(null); setAdding(open.asset_code); }} />}
  </>;
}

function TradeDialog({ investments, initialCode, onClose, onSaved }: { investments: Investment[]; initialCode: string; onClose: () => void; onSaved: () => void }) {
  const { label, toStorage } = useCurrency(); const { busy, error, run } = useAction();
  const custom = investments.filter((item) => item.asset_type === "other");
  const [code, setCode] = useState(initialCode || ASSETS[0].code); const [name, setName] = useState(""); const [side, setSide] = useState<"buy" | "sell">("buy"); const [quantity, setQuantity] = useState(""); const [amount, setAmount] = useState(""); const [date, setDate] = useState(today); const [note, setNote] = useState("");
  const owned = investments.find((item) => item.asset_code === code); const held = owned ? holding(owned.investment_transactions).quantity : 0;
  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      const count = Number(quantity); const paid = toStorage(amount); if (!(count > 0) || !paid || !date) throw new UserError("مقدار، مبلغ و تاریخ را وارد کن.");
      if (code === "new" && !name.trim()) throw new UserError("نام دارایی را بنویس.");
      const asset = ASSETS.find((item) => item.code === code); const existing = investments.find((item) => code === "new" ? item.asset_type === "other" && item.asset_name === name.trim() : item.asset_code === code && item.asset_type === (asset?.type ?? "other"));
      const trade = { transaction_type: side, quantity: count, amount_paid: paid, occurred_on: date, note: note.trim() };
      if (!holding([...existing?.investment_transactions ?? [], { ...trade, id: "", created_at: new Date().toISOString() }]).valid) throw new UserError("بیشتر از موجودی آن تاریخ نمی‌توانی بفروشی.");
      const db = createClient(); const user_id = await currentUserId();
      const created = existing ? null : must(await db.from("investments").insert({ user_id, asset_type: asset?.type ?? "other", asset_code: asset?.code ?? crypto.randomUUID().slice(0, 30), asset_name: asset?.name ?? name.trim() }).select("id").single());
      const saved = await db.from("investment_transactions").insert({ user_id, investment_id: existing?.id ?? created!.id, ...trade });
      if (saved.error && created) await db.from("investments").delete().eq("id", created.id);
      must(saved); onSaved(); onClose();
    });
  }
  return <Dialog title="خرید یا فروش دارایی" onClose={onClose}><form className="form" onSubmit={submit}>
    <Segmented label="نوع معامله" value={side} onChange={setSide} options={[["buy", "خرید"], ["sell", "فروش"]]} />
    <Field label="دارایی" wide><AppSelect value={code} onValueChange={setCode} options={[...ASSETS.map((item) => ({ value: item.code, label: `${item.name} (${ASSET_TYPES[item.type]})` })), ...custom.map((item) => ({ value: item.asset_code, label: item.asset_name })), { value: "new", label: "دارایی دیگر…" }]} /></Field>
    {code === "new" && <Field label="نام دارایی" wide><AppInput value={name} maxLength={100} required onChange={(event) => setName(event.target.value)} /></Field>}
    <Field label={`مقدار (${unitOf(code)})`}><AppQuantityInput value={quantity} onValueChange={setQuantity} required /></Field>
    <Field label={`کل مبلغ (${label})`}><AppAmountInput value={amount} onValueChange={setAmount} required /></Field>
    {side === "sell" && held > 0 && <div className="field--wide"><AppButton type="button" variant="soft" onClick={() => setQuantity(held.toFixed(8).replace(/\.?0+$/, ""))}>فروش همه ({quantityFormat.format(held)} {unitOf(code)})</AppButton></div>}
    <DateField label="تاریخ" value={date} onChange={setDate} />
    <Field label="یادداشت (اختیاری)"><AppInput value={note} maxLength={1000} onChange={(event) => setNote(event.target.value)} /></Field>
    {error && <p className="message is-error" role="alert">{error}</p>}
    <footer className="form__footer"><AppButton disabled={busy}>{busy ? "در حال ثبت…" : side === "buy" ? "ثبت خرید" : "ثبت فروش"}</AppButton></footer>
  </form></Dialog>;
}

function HistoryDialog({ item, onClose, onSaved, onTrade }: { item: Investment; onClose: () => void; onSaved: () => void; onTrade: () => void }) {
  const { formatDate } = useCurrency(); const { busy, error, run } = useAction();
  const rows = [...item.investment_transactions].sort((a, b) => b.occurred_on.localeCompare(a.occurred_on) || b.created_at.localeCompare(a.created_at));
  const removeTrade = (id: string) => void run(async () => {
    if (!holding(rows.filter((row) => row.id !== id)).valid) throw new UserError("با حذف این خرید، فروش‌های بعدی از موجودی بیشتر می‌شوند. اول آن‌ها را حذف کن.");
    must(await createClient().from("investment_transactions").delete().eq("id", id)); onSaved();
  });
  const removeAll = () => void run(async () => { await removeWithUndo("دارایی حذف شد.", "investments", [item.id], [{ table: "investment_transactions", column: "investment_id" }]); onClose(); });
  return <Dialog title={item.asset_name} onClose={onClose}>
    <div className="history">{rows.map((row) => <div className="row row--slim" key={row.id}><span className="row__text"><strong>{row.transaction_type === "buy" ? "خرید" : "فروش"} {quantityFormat.format(Number(row.quantity))} {unitOf(item.asset_code)}</strong><small>{formatDate(row.occurred_on)}{row.note && ` · ${row.note}`}</small></span><b><Money amount={Number(row.amount_paid ?? 0)} /></b><DeleteButton disabled={busy} confirmLabel="مطمئنی؟" onDelete={() => removeTrade(row.id)} /></div>)}{!rows.length && <p className="hint">معامله‌ای نمانده است.</p>}</div>
    {error && <p className="message is-error" role="alert">{error}</p>}
    <footer className="form__footer"><DeleteButton undoable disabled={busy} label="حذف کل دارایی" onDelete={removeAll} /><AppButton onClick={onTrade}>خرید یا فروش</AppButton></footer>
  </Dialog>;
}
