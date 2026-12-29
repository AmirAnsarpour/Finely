"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { Markdown, Thinking, useAiState, useUnits } from "@/components/ai-parts";
import { BrandMark } from "@/components/brand-logo";
import { useCurrency } from "@/components/currency-provider";
import { Card, EmptyState, Loading, PageHeader } from "@/components/panel";
import { AppAmountInput, AppButton, AppInput, AppSelect, DeleteButton, Field } from "@/components/ui-controls";
import { Icon } from "@/components/icons";
import { DEFAULT_MODEL, listAiModels, oldConnection, PROVIDERS, readAi, removeAi, saveAi, spendingSummary, streamAi, writeAi, type AiSettings, type Analysis, type ChatMessage, type Connection, type Provider, type UsageRow } from "@/lib/ai";
import { runAnalysis } from "@/lib/ai-analysis";
import { errorMessage, UserError } from "@/lib/errors";
import { loadBudgets, perCalendar, readBook } from "@/lib/finance";
import { dataChanged, useAction, useQuery } from "@/lib/hooks";
import { toIso } from "@/lib/dates";

const loadPage = perCalendar(async (calendar) => { const [analyses, chat, old, book, budgets] = await Promise.all([readAi("analyses"), readAi("chat"), oldConnection(), readBook(calendar), loadBudgets()]); return { analyses, chat, old, book, budgets }; });
const number = new Intl.NumberFormat("fa-IR");
const PURPOSES: Record<string, string> = { analysis: "تحلیل ماهانه", chat: "گفت‌وگو", category: "بررسی دسته", guess: "حدس دسته", budgets: "پیشنهاد بودجه", goals: "پیشنهاد هدف", debts: "تسویهٔ بدهی", "quick-add": "ثبت با یک جمله" };

/** For the admin alone. The server refuses everybody else on its own; hiding the page is only good manners. */
export function InsightsWorkspace() {
  const state = useAiState();
  return state?.admin ? <Workspace settings={state.settings} usage={state.usage ?? []} /> : <><PageHeader title="تحلیل هوشمند" />{!state ? <Loading retry={dataChanged} /> : <Card>{state.unclaimed ? <EmptyState icon="settings" title="هنوز مدیری تعیین نشده"><p>اگر سایت مال توست، این شناسه را در متغیر <code>ADMIN_USER_IDS</code> سرور بگذار:</p><code dir="ltr">{state.unclaimed}</code></EmptyState> : <EmptyState icon="lock" title="این صفحه برای مدیر سایت است" />}</Card>}</>;
}
function Workspace({ settings, usage }: { settings?: AiSettings; usage: UsageRow[] }) {
  const { ready, calendar } = useCurrency(); const { data, error, reload } = useQuery(loadPage[calendar]); const units = useUnits(); const [editing, setEditing] = useState(false);
  const summary = data && ready ? spendingSummary(data.book, data.budgets, units) : "";
  return <>
    <PageHeader title="تحلیل هوشمند" description="فقط تو این صفحه را می‌بینی">{settings && !editing && <AppButton variant="soft" icon="settings" onClick={() => setEditing(true)}>اتصال</AppButton>}</PageHeader>
    {!data || !ready ? <Loading error={error} retry={reload} /> : !settings || editing ? <Connect initial={settings ?? null} old={data.old} onClose={settings ? () => setEditing(false) : undefined} /> : <>
      <Analyses items={data.analyses} />
      <Chat initial={data.chat} />
      <UsageCard rows={usage} settings={settings} />
      <Card title="چه چیزی فرستاده می‌شود؟"><p className="hint">تحلیل و گفت‌وگو فقط جمع هر دسته در شش ماه را می‌بینند؛ نه یادداشت، نه برچسب، نه نام حساب و نه تک‌تک تراکنش‌ها. درخواست از سرور سایت به {PROVIDERS[settings.provider]} می‌رود.</p>
        <details className="chart__table"><summary>دیدن متن کامل (حدود {number.format(Math.ceil(summary.length / 3))} توکن)</summary><pre className="sent" dir="auto" tabIndex={0}>{summary}</pre></details></Card></>}
  </>;
}

type Draft = Omit<AiSettings, "perPerson" | "everyone"> & { key: string; perPerson: string; everyone: string };
function Connect({ initial, old, onClose }: { initial: AiSettings | null; old: (Connection & Partial<AiSettings>) | null; onClose?: () => void }) {
  const { busy, error, run } = useAction(); const [models, setModels] = useState<string[]>([]);
  const [draft, setDraft] = useState<Draft>(() => { const from = initial ?? old; return { provider: from?.provider ?? "anthropic", key: initial ? "" : old?.key ?? "", model: from?.model ?? DEFAULT_MODEL.anthropic!, baseUrl: from?.baseUrl ?? "", language: from?.language ?? "fa", autoMonthly: from?.autoMonthly ?? false, perPerson: String(initial?.perPerson ?? 30), everyone: String(initial?.everyone ?? 500) }; });
  const change = (next: Partial<Draft>) => setDraft((before) => ({ ...before, ...next })); const kept = initial?.provider === draft.provider && initial.baseUrl === draft.baseUrl.trim();
  function check() { if (draft.provider === "custom" ? !/^https?:\/\/\S+$/.test(draft.baseUrl.trim()) : !draft.key.trim() && !kept) throw new UserError(draft.provider === "custom" ? "نشانی سرویس را کامل وارد کن؛ مثلاً https://example.com/v1" : "کلید API را وارد کن."); }
  const find = () => void run(async () => { check(); const found = await listAiModels(draft); if (!found.length) throw new UserError("این سرویس مدلی معرفی نکرد. نام مدل را دستی بنویس."); setModels(found); if (!found.includes(draft.model)) change({ model: found[0] }); });
  function submit(event: FormEvent) { event.preventDefault(); void run(async () => { check(); if (!draft.model.trim()) throw new UserError("یک مدل انتخاب کن."); const { key, ...rest } = draft; await saveAi({ ...rest, perPerson: Number(draft.perPerson), everyone: Number(draft.everyone) }, key); dataChanged(); onClose?.(); }); }
  return <Card><div className="connect"><div className="connect__intro"><BrandMark size={52} /><div><h2>{initial ? "تنظیم اتصال" : "یک سرویس برای کل سایت وصل کن"}</h2><p className="hint">همهٔ کاربرها از همین اتصال استفاده می‌کنند، ولی کلید را هیچ‌کس نمی‌بیند: رمزشده روی سرور می‌ماند و به هیچ مرورگری فرستاده نمی‌شود. کاربرها فقط چند کار مشخص می‌توانند بخواهند و متن درخواست را خود سرور می‌نویسد. گفت‌وگو و تحلیل فقط مال توست.</p></div></div>
    <form className="form" onSubmit={submit}>
      <Field label="سرویس"><AppSelect value={draft.provider} onValueChange={(value) => { const provider = value as Provider; setModels([]); change({ provider, key: "", model: DEFAULT_MODEL[provider] ?? "" }); }} options={Object.entries(PROVIDERS).map(([value, label]) => ({ value, label }))} /></Field>
      <Field label={draft.provider === "custom" ? "کلید API (اگر لازم است)" : "کلید API"}><AppInput type="password" dir="ltr" autoComplete="off" placeholder={kept ? "کلید فعلی می‌ماند" : undefined} value={draft.key} onChange={(event) => change({ key: event.target.value })} /></Field>
      {draft.provider === "custom" && <Field label="نشانی سرویس" wide><AppInput dir="ltr" inputMode="url" placeholder="https://example.com/v1" value={draft.baseUrl} onChange={(event) => change({ baseUrl: event.target.value })} /></Field>}
      <Field label="مدل">{models.length ? <AppSelect value={draft.model} onValueChange={(model) => change({ model })} options={models.map((value) => ({ value, label: value }))} /> : <AppInput dir="ltr" value={draft.model} onChange={(event) => change({ model: event.target.value })} />}</Field>
      <div className="field field--action"><AppButton type="button" variant="soft" disabled={busy} onClick={find}>گرفتن فهرست مدل‌ها</AppButton></div>
      <Field label="سقف روزانهٔ هر نفر"><AppAmountInput value={draft.perPerson} onValueChange={(perPerson) => change({ perPerson })} placeholder="۰" /></Field>
      <Field label="سقف روزانهٔ همه با هم"><AppAmountInput value={draft.everyone} onValueChange={(everyone) => change({ everyone })} placeholder="۰" /></Field>
      <p className="hint field--wide">تعداد درخواست در روز است، برای کاربرهای دیگر. خودت سقف نداری.</p>
      <Field label="زبان پاسخ" wide><AppSelect value={draft.language} onValueChange={(value) => change({ language: value as AiSettings["language"] })} options={[{ value: "fa", label: "فارسی" }, { value: "en", label: "انگلیسی" }, { value: "auto", label: "هم‌زبان با دسته‌ها" }]} /></Field>
      <label className="check"><input type="checkbox" checked={draft.autoMonthly} onChange={(event) => change({ autoMonthly: event.target.checked })} />هر ماه خودکار یک تحلیل برای من بنویس</label>
      {error && <p className="message is-error" role="alert">{error}</p>}
      <footer className="form__footer">{initial && <DeleteButton label="قطع اتصال" confirmLabel="برای همه قطع شود؟" onDelete={() => void run(async () => { await removeAi(); dataChanged(); onClose?.(); })} />}{onClose && <AppButton type="button" variant="ghost" onClick={onClose}>انصراف</AppButton>}<AppButton disabled={busy}>{busy ? "کمی صبر کن…" : "ذخیره"}</AppButton></footer>
    </form></div></Card>;
}

function Analyses({ items }: { items: Analysis[] }) {
  const { formatDate, calendar } = useCurrency(); const { busy, error, run } = useAction(); const [text, setText] = useState(""); const [open, setOpen] = useState<string | null>(null);
  const shown = items.find((item) => item.id === open) ?? items[0];
  return <Card title="تحلیل ماهانه" aside={<AppButton icon="sparkle" disabled={busy} onClick={() => void run(async () => { setText(""); setOpen(null); try { await runAnalysis(calendar, false, setText); } finally { setText(""); } })}>{busy ? "در حال نوشتن…" : "تحلیل تازه"}</AppButton>}>
    {error && <p className="message is-error" role="alert">{error}</p>}
    {busy ? text ? <Markdown text={text} /> : <Thinking label="در حال خواندن شش ماه اخیر…" /> : shown ? <><Markdown text={shown.content} /><footer className="analysis__footer"><small>{formatDate(toIso(new Date(shown.createdAt)))} · <bdi>{shown.model}</bdi></small><DeleteButton onDelete={() => void run(async () => { await writeAi("analyses", items.filter((item) => item.id !== shown.id)); setOpen(null); dataChanged(); })} /></footer></> : <p className="hint">یک تحلیل بگیر تا ببینی خرجت کجا بالا رفته و کجا جای صرفه‌جویی هست.</p>}
    {!busy && items.length > 1 && <div className="presets" role="group" aria-label="تحلیل‌های قبلی">{items.map((item) => <button type="button" className="chip" key={item.id} aria-pressed={item === shown} onClick={() => setOpen(item.id)}>{formatDate(toIso(new Date(item.createdAt)))}</button>)}</div>}
  </Card>;
}

const STARTERS = ["این ماه کجا بیشتر از معمول خرج کرده‌ام؟", "برای پس‌انداز بیشتر از کدام دسته شروع کنم؟", "روند شش ماهم چطور بوده؟"];
function Chat({ initial }: { initial: ChatMessage[] }) {
  const [messages, setMessages] = useState(initial); const [input, setInput] = useState(""); const [reply, setReply] = useState<string | null>(null); const [error, setError] = useState(""); const abort = useRef<AbortController | null>(null); const end = useRef<HTMLDivElement>(null);
  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => { const box = end.current; if (box) box.scrollTop = box.scrollHeight; }, [messages, reply]);
  const save = (next: ChatMessage[]) => { setMessages(next); return writeAi("chat", next.slice(-100)); };
  async function send(text: string) {
    const content = text.trim(); if (!content || reply !== null) return;
    const control = abort.current = new AbortController(); const next: ChatMessage[] = [...messages, { role: "user", content }]; setInput(""); setError(""); setReply(""); setMessages(next);
    // Older turns are dropped from the request, but the first one sent must still be the user's.
    const recent = next.slice(-20); while (recent[0].role !== "user") recent.shift();
    try { await save([...next, { role: "assistant", content: await streamAi("chat", recent, setReply, control.signal) }]); }
    catch (reason) { setMessages(messages); setInput(content); if (!control.signal.aborted) setError(errorMessage(reason)); }
    finally { setReply(null); }
  }
  return <Card title="گفت‌وگو دربارهٔ پولت" aside={messages.length > 0 && reply === null && <DeleteButton label="پاک کردن گفت‌وگو" onDelete={() => { void save([]); }} />}>
    {messages.length > 0 ? <div className="chat" ref={end} role="log" aria-label="گفت‌وگو" tabIndex={0}>{messages.map((item, index) => <div key={index} className={`bubble is-${item.role}`}>{item.role === "user" ? <p dir="auto">{item.content}</p> : <Markdown text={item.content} />}</div>)}{reply !== null && <div className="bubble is-assistant">{reply ? <Markdown text={reply} /> : <Thinking />}</div>}</div>
      : <div className="presets">{STARTERS.map((text) => <button type="button" className="chip" key={text} onClick={() => void send(text)}>{text}</button>)}</div>}
    {error && <p className="message is-error" role="alert">{error}</p>}
    <form className="chat__form" onSubmit={(event) => { event.preventDefault(); void send(input); }}><AppInput aria-label="پیام" placeholder="بپرس…" value={input} maxLength={4000} onChange={(event) => setInput(event.target.value)} />{reply === null ? <button className="send" aria-label="فرستادن" disabled={!input.trim()}><Icon name="send" /></button> : <button type="button" className="send" aria-label="توقف" onClick={() => abort.current?.abort()}><Icon name="close" /></button>}</form>
  </Card>;
}

function UsageCard({ rows, settings }: { rows: UsageRow[]; settings: AiSettings }) {
  return <Card title="مصرف کل سایت در ۳۰ روز">{rows.length ? <div className="table-scroll" tabIndex={0} role="region" aria-label="مصرف هوش مصنوعی"><table className="table"><thead><tr><th>کار</th><th>تعداد</th><th>چند نفر</th><th>توکن ورودی</th><th>توکن خروجی</th></tr></thead><tbody>{rows.map((row) => <tr key={row.task}><th scope="row">{PURPOSES[row.task] ?? row.task}</th><td>{number.format(row.count)}</td><td>{number.format(row.people)}</td><td>{number.format(row.input)}</td><td>{number.format(row.output)}</td></tr>)}</tbody></table></div> : <p className="hint">هنوز استفاده‌ای ثبت نشده.</p>}<p className="hint">هر نفر تا {number.format(settings.perPerson)} و همه با هم تا {number.format(settings.everyone)} درخواست در روز. متن پرسش‌ها و جواب‌ها ثبت نمی‌شود.</p></Card>;
}
