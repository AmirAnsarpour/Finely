"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { Markdown, Thinking, useUnits } from "@/components/ai-parts";
import { BrandMark } from "@/components/brand-logo";
import { useCurrency } from "@/components/currency-provider";
import { Card, Loading, PageHeader } from "@/components/panel";
import { AppButton, AppInput, AppSelect, DeleteButton, Field } from "@/components/ui-controls";
import { Icon } from "@/components/icons";
import { askAi, DEFAULT_MODEL, loadAi, PROMPTS, spendingSummary, writeAi, type AiConfig, type Analysis, type UsageEntry } from "@/lib/ai";
import { runAnalysis } from "@/lib/ai-analysis";
import { listModels, PROVIDERS, type ChatMessage, type Provider } from "@/lib/ai-client";
import { errorMessage, UserError } from "@/lib/errors";
import { loadBudgets, perCalendar, readBook } from "@/lib/finance";
import { dataChanged, useAction, useQuery } from "@/lib/hooks";
import { toIso } from "@/lib/dates";

const loadPage = perCalendar(async (calendar) => { const [ai, book, budgets] = await Promise.all([loadAi(), readBook(calendar), loadBudgets()]); return { ai, book, budgets }; });
const number = new Intl.NumberFormat("fa-IR");
const PURPOSES: Record<string, string> = { analysis: "تحلیل ماهانه", chat: "گفت‌وگو", category: "بررسی دسته", guess: "حدس دسته", budgets: "پیشنهاد بودجه", goals: "پیشنهاد هدف", debts: "تسویهٔ بدهی", "quick-add": "ثبت با یک جمله" };

export function InsightsWorkspace() {
  const { ready, calendar } = useCurrency(); const { data, error, reload } = useQuery(loadPage[calendar]); const units = useUnits(); const [editing, setEditing] = useState(false);
  const config = data?.ai.config ?? null; const summary = data && ready ? spendingSummary(data.book, data.budgets, units) : "";
  return <>
    <PageHeader title="تحلیل هوشمند" description="با هوش مصنوعی و کلید خودت، از عددهایت سر دربیاور">{config && !editing && <AppButton variant="soft" icon="settings" onClick={() => setEditing(true)}>اتصال</AppButton>}</PageHeader>
    {!data || !ready ? <Loading error={error} retry={reload} /> : !config || editing ? <Connect initial={config} onClose={config ? () => setEditing(false) : undefined} /> : <>
      <Analyses items={data.ai.analyses} />
      <Chat initial={data.ai.chat} system={PROMPTS.chat(config, summary)} />
      <Card title="چه چیزی فرستاده می‌شود؟"><p className="hint">تحلیل و گفت‌وگو فقط جمع هر دسته در شش ماه را می‌بینند؛ نه یادداشت، نه برچسب، نه نام حساب و نه تک‌تک تراکنش‌ها. درخواست از مرورگر تو مستقیم به {PROVIDERS[config.provider]} می‌رود. فقط در فرم تراکنش، یادداشت یا جمله‌ای که خودت می‌نویسی هم برای حدس دسته و پر کردن فرم فرستاده می‌شود.</p>
        <details className="chart__table"><summary>دیدن متن کامل (حدود {number.format(Math.ceil(summary.length / 3))} توکن)</summary><pre className="sent" dir="auto" tabIndex={0}>{summary}</pre></details></Card>
      <UsageCard entries={data.ai.usage} /></>}
  </>;
}

function Connect({ initial, onClose }: { initial: AiConfig | null; onClose?: () => void }) {
  const { busy, error, run } = useAction(); const [draft, setDraft] = useState<AiConfig>(initial ?? { provider: "anthropic", key: "", model: DEFAULT_MODEL.anthropic!, baseUrl: "", language: "fa", autoMonthly: false }); const [models, setModels] = useState<string[]>([]);
  const change = (next: Partial<AiConfig>) => setDraft((old) => ({ ...old, ...next }));
  function check() { if (draft.provider === "custom" ? !/^https?:\/\/\S+$/.test(draft.baseUrl.trim()) : !draft.key.trim()) throw new UserError(draft.provider === "custom" ? "نشانی سرویس را کامل وارد کن؛ مثلاً https://example.com/v1" : "کلید API را وارد کن."); }
  const find = () => void run(async () => { check(); const found = await listModels({ ...draft, key: draft.key.trim() }); if (!found.length) throw new UserError("این سرویس مدلی معرفی نکرد. نام مدل را دستی بنویس."); setModels(found); if (!found.includes(draft.model)) change({ model: found[0] }); });
  function submit(event: FormEvent) { event.preventDefault(); void run(async () => { check(); if (!draft.model.trim()) throw new UserError("یک مدل انتخاب کن."); await writeAi("config", { ...draft, key: draft.key.trim(), model: draft.model.trim(), baseUrl: draft.baseUrl.trim() }); dataChanged(); onClose?.(); }); }
  return <Card><div className="connect"><div className="connect__intro"><BrandMark size={52} /><div><h2>{initial ? "تنظیم اتصال" : "سرویس خودت را وصل کن"}</h2><p className="hint">کلید فقط در همین مرورگر می‌ماند، به سرور ما نمی‌رسد و با خروج از حساب پاک می‌شود. هزینهٔ استفاده را خود سرویس از حسابت کم می‌کند. روی کامپیوتر دیگران وصلش نکن.</p></div></div>
    <form className="form" onSubmit={submit}>
      <Field label="سرویس"><AppSelect value={draft.provider} onValueChange={(value) => { const provider = value as Provider; setModels([]); change({ provider, key: "", model: DEFAULT_MODEL[provider] ?? "" }); }} options={Object.entries(PROVIDERS).map(([value, label]) => ({ value, label }))} /></Field>
      <Field label={draft.provider === "custom" ? "کلید API (اگر لازم است)" : "کلید API"}><AppInput type="password" dir="ltr" autoComplete="off" value={draft.key} onChange={(event) => change({ key: event.target.value })} /></Field>
      {draft.provider === "custom" && <Field label="نشانی سرویس" wide><AppInput dir="ltr" inputMode="url" placeholder="https://example.com/v1" value={draft.baseUrl} onChange={(event) => change({ baseUrl: event.target.value })} /></Field>}
      <Field label="مدل">{models.length ? <AppSelect value={draft.model} onValueChange={(model) => change({ model })} options={models.map((value) => ({ value, label: value }))} /> : <AppInput dir="ltr" value={draft.model} onChange={(event) => change({ model: event.target.value })} />}</Field>
      <div className="field field--action"><AppButton type="button" variant="soft" disabled={busy} onClick={find}>گرفتن فهرست مدل‌ها</AppButton></div>
      <Field label="زبان پاسخ" wide><AppSelect value={draft.language} onValueChange={(value) => change({ language: value as AiConfig["language"] })} options={[{ value: "fa", label: "فارسی" }, { value: "en", label: "انگلیسی" }, { value: "auto", label: "هم‌زبان با دسته‌ها" }]} /></Field>
      <label className="check"><input type="checkbox" checked={draft.autoMonthly} onChange={(event) => change({ autoMonthly: event.target.checked })} />هر ماه خودکار یک تحلیل بنویس</label>
      {error && <p className="message is-error" role="alert">{error}</p>}
      <footer className="form__footer">{initial && <DeleteButton label="قطع اتصال" confirmLabel="کلید پاک شود؟" onDelete={() => void run(async () => { await writeAi("config", null); dataChanged(); onClose?.(); })} />}{onClose && <AppButton type="button" variant="ghost" onClick={onClose}>انصراف</AppButton>}<AppButton disabled={busy}>{busy ? "کمی صبر کن…" : "ذخیره"}</AppButton></footer>
    </form></div></Card>;
}

function Analyses({ items }: { items: Analysis[] }) {
  const { formatDate } = useCurrency(); const units = useUnits(); const { busy, error, run } = useAction(); const [text, setText] = useState(""); const [open, setOpen] = useState<string | null>(null);
  const shown = items.find((item) => item.id === open) ?? items[0];
  return <Card title="تحلیل ماهانه" aside={<AppButton icon="sparkle" disabled={busy} onClick={() => void run(async () => { setText(""); setOpen(null); try { await runAnalysis(units, false, setText); } finally { setText(""); } })}>{busy ? "در حال نوشتن…" : "تحلیل تازه"}</AppButton>}>
    {error && <p className="message is-error" role="alert">{error}</p>}
    {busy ? text ? <Markdown text={text} /> : <Thinking label="در حال خواندن شش ماه اخیر…" /> : shown ? <><Markdown text={shown.content} /><footer className="analysis__footer"><small>{formatDate(toIso(new Date(shown.createdAt)))} · <bdi>{shown.model}</bdi></small><DeleteButton onDelete={() => void run(async () => { await writeAi("analyses", items.filter((item) => item.id !== shown.id)); setOpen(null); dataChanged(); })} /></footer></> : <p className="hint">یک تحلیل بگیر تا ببینی خرجت کجا بالا رفته و کجا جای صرفه‌جویی هست.</p>}
    {!busy && items.length > 1 && <div className="presets" role="group" aria-label="تحلیل‌های قبلی">{items.map((item) => <button type="button" className="chip" key={item.id} aria-pressed={item === shown} onClick={() => setOpen(item.id)}>{formatDate(toIso(new Date(item.createdAt)))}</button>)}</div>}
  </Card>;
}

const STARTERS = ["این ماه کجا بیشتر از معمول خرج کرده‌ام؟", "برای پس‌انداز بیشتر از کدام دسته شروع کنم؟", "روند شش ماهم چطور بوده؟"];
function Chat({ initial, system }: { initial: ChatMessage[]; system: string }) {
  const [messages, setMessages] = useState(initial); const [input, setInput] = useState(""); const [reply, setReply] = useState<string | null>(null); const [error, setError] = useState(""); const abort = useRef<AbortController | null>(null); const end = useRef<HTMLDivElement>(null);
  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => { const box = end.current; if (box) box.scrollTop = box.scrollHeight; }, [messages, reply]);
  const save = (next: ChatMessage[]) => { setMessages(next); return writeAi("chat", next.slice(-100)); };
  async function send(text: string) {
    const content = text.trim(); if (!content || reply !== null) return;
    const control = abort.current = new AbortController(); const next: ChatMessage[] = [...messages, { role: "user", content }]; setInput(""); setError(""); setReply(""); setMessages(next);
    // Older turns are dropped from the request, but the first one sent must still be the user's.
    const recent = next.slice(-20); while (recent[0].role !== "user") recent.shift();
    try { await save([...next, { role: "assistant", content: await askAi("chat", system, recent, setReply, control.signal) }]); }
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

function UsageCard({ entries }: { entries: UsageEntry[] }) {
  if (!entries.length) return null;
  const groups = new Map<string, { count: number; input: number; output: number }>();
  for (const item of entries) { const group = groups.get(item.purpose) ?? { count: 0, input: 0, output: 0 }; group.count++; group.input += item.input ?? 0; group.output += item.output ?? 0; groups.set(item.purpose, group); }
  return <Card title="مصرف تو" aside={<DeleteButton label="پاک کردن" onDelete={() => { void writeAi("usage", []).then(dataChanged); }} />}><div className="table-scroll" tabIndex={0} role="region" aria-label="مصرف هوش مصنوعی"><table className="table"><thead><tr><th>کار</th><th>تعداد</th><th>توکن ورودی</th><th>توکن خروجی</th></tr></thead><tbody>{[...groups].map(([purpose, group]) => <tr key={purpose}><th scope="row">{PURPOSES[purpose] ?? purpose}</th><td>{number.format(group.count)}</td><td>{number.format(group.input)}</td><td>{number.format(group.output)}</td></tr>)}</tbody></table></div><p className="hint">آخرین ۵۰۰ درخواست در همین مرورگر. هزینهٔ دقیق را در پنل خود سرویس ببین.</p></Card>;
}
