"use client";

import { useMemo, useRef, useState } from "react";
import { useCurrency } from "@/components/currency-provider";
import { Card, Dialog, Money } from "@/components/panel";
import { AppButton, AppSelect, Field, Segmented } from "@/components/ui-controls";
import { UserError } from "@/lib/errors";
import { active, loadBook, seedDefaults, TRANSACTION_TYPES } from "@/lib/finance";
import { dataChanged, useAction, useQuery } from "@/lib/hooks";
import { FIELDS, guessColumns, guessUnit, readEntries, readSheet, type Columns, type FieldName, type Sheet } from "@/lib/sheet";
import { importEntries } from "@/lib/sheet-import";
import { showToast } from "@/lib/undo";

const number = new Intl.NumberFormat("fa-IR");

/** For someone who comes from another app, or has a statement from their bank. */
export function SheetImport() {
  const { busy, error, run } = useAction(); const input = useRef<HTMLInputElement>(null); const [file, setFile] = useState<{ name: string; sheet: Sheet } | null>(null); const [result, setResult] = useState("");
  return <Card title="از اپ دیگری آمده‌ای؟" fold="upload">
    <p className="hint">از پولکی، هر اپ دیگر یا سایت بانکت خروجی اکسل یا CSV بگیر و همین‌جا بیاور. ستون‌ها را خودمان پیدا می‌کنیم و قبل از ذخیره نشانت می‌دهیم. فایل داخل مرورگر خودت خوانده می‌شود.</p>
    {error && <p className="message is-error" role="alert">{error}</p>}{result && <p className="message" role="status">{result}</p>}
    <div className="backup__actions"><AppButton variant="soft" icon="upload" disabled={busy} onClick={() => input.current?.click()}>{busy ? "در حال خواندن…" : "انتخاب فایل اکسل"}</AppButton></div>
    <input ref={input} type="file" hidden accept=".xlsx,.xlsm,.csv,.xls,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" aria-label="فایل اکسل" onChange={(event) => { const chosen = event.target.files?.[0]; event.target.value = ""; if (chosen) void run(async () => { setResult(""); setFile({ name: chosen.name, sheet: await readSheet(chosen) }); }); }} />
    {file && <SheetDialog {...file} onClose={() => setFile(null)} onDone={(message) => { setFile(null); setResult(message); }} />}
  </Card>;
}

const MAIN: FieldName[] = ["date", "amount", "type", "category", "account", "note"]; const OTHERS: FieldName[] = ["sub", "income", "expense", "to", "tags"];
function SheetDialog({ name, sheet, onClose, onDone }: { name: string; sheet: Sheet; onClose: () => void; onDone: (message: string) => void }) {
  const { calendar, formatDate, code } = useCurrency(); const { busy, error, run } = useAction(); const { data: book } = useQuery(loadBook[calendar]); const guess = useMemo(() => guessColumns(sheet), [sheet]); const [columns, setColumns] = useState<Columns>(guess.columns); const [part, setPart] = useState(0);
  const [found] = useState(() => guessUnit(sheet)); const [unit, setUnit] = useState<"IRT" | "IRR">(found ?? (code === "IRR" ? "IRR" : "IRT")); const [kind, setKind] = useState<"expense" | "income">("expense"); const [accountId, setAccountId] = useState("");
  const [more, setMore] = useState(false); const { entries, skipped, assumed } = useMemo(() => readEntries(sheet, guess.header, columns, kind), [sheet, guess, columns, kind]); const rate = unit === "IRR" ? 1 : 10;
  const width = Math.max(...sheet.slice(0, 50).map((row) => row.length)); const sample = (index: number) => sheet.slice(guess.header + 1, guess.header + 20).find((row) => row[index])?.[index].slice(0, 24) ?? "خالی";
  const options = [{ value: "none", label: "ندارد" }, ...Array.from({ length: width }, (_, index) => ({ value: String(index), label: (guess.header >= 0 && sheet[guess.header][index]) || `ستون ${number.format(index + 1)}: ${sample(index)}` }))];
  const accounts = active(book?.accounts ?? []); const homeless = entries.some((entry) => !entry.account); const target = accounts.find((item) => item.id === accountId)?.id ?? accounts[0]?.id;
  const sum = (type: "income" | "expense") => entries.reduce((total, entry) => entry.type === type ? total + Math.round(entry.amount * rate) : total, 0); const lost = skipped.date + skipped.amount + skipped.transfer; const count = (type: string) => entries.filter((entry) => entry.type === type).length;
  const select = (field: FieldName) => <Field key={field} label={FIELDS[field]}><AppSelect value={String(columns[field] ?? "none")} onValueChange={(value) => setColumns((old) => ({ ...old, [field]: value === "none" ? undefined : Number(value) }))} options={options} /></Field>;
  const start = () => void run(async () => {
    if (!entries.length) throw new UserError("ستون تاریخ و مبلغ را انتخاب کن."); let fallback = target;
    if (homeless && !fallback) { await seedDefaults(); dataChanged(); throw new UserError("یک حساب برایت ساختیم. انتخابش کن و دوباره بزن."); }
    fallback ??= ""; const { added, known, undo } = await importEntries(entries, rate, fallback, Boolean(book?.extended), setPart); dataChanged();
    if (added) showToast({ text: `${number.format(added)} تراکنش وارد شد.`, undo: async () => { await undo(); dataChanged(); } });
    onDone(`${number.format(added)} تراکنش وارد شد.${known ? ` ${number.format(known)} مورد از قبل بود و دوباره اضافه نشد.` : ""}${lost ? ` ${number.format(lost)} ردیف خوانده نشد.` : ""}${added ? " حالا در نمای کلی «موجودی واقعی» را بزن تا ماندهٔ حساب‌ها درست شود." : ""}`);
  });
  return <Dialog title="آوردن از فایل" onClose={() => { if (!busy) onClose(); }}><form className="form" onSubmit={(event) => { event.preventDefault(); start(); }}>
    <p className="hint field--wide"><bdi>{name}</bdi> · {number.format(sheet.length - guess.header - 1)} ردیف. {guess.header >= 0 ? "ببین درست خوانده‌ایم." : "نام ستون‌ها را پیدا نکردیم؛ خودت بگو هر کدام چیست."}</p>
    <div className="field field--wide"><span>مبلغ‌های فایل به چه واحدی است؟</span><Segmented label="واحد مبلغ‌ها" value={unit} onChange={setUnit} options={[["IRT", "تومان"], ["IRR", "ریال"]]} /></div>
    {assumed > 0 && <div className="field field--wide"><span>{assumed < entries.length ? `نوع ${number.format(assumed)} ردیف معلوم نیست. چه هستند؟` : "این ردیف‌ها چه هستند؟"}</span><Segmented label="نوع ردیف‌ها" value={kind} onChange={setKind} options={[["expense", "هزینه"], ["income", "درآمد"]]} /></div>}
    {homeless && accounts.length > 0 && <Field label={columns.account === undefined ? "در کدام حساب ثبت شود؟" : "ردیف‌های بدون حساب کجا بروند؟"} wide><AppSelect value={target ?? ""} onValueChange={setAccountId} options={accounts.map((item) => ({ value: item.id, label: item.name }))} /></Field>}
    {entries.length > 0 ? <div className="field--wide"><h3 className="section-label">این‌طور ثبت می‌شود</h3><div className="table-scroll" tabIndex={0} role="region" aria-label="پیش‌نمایش"><table className="plain"><thead><tr><th>تاریخ</th><th>نوع</th><th>مبلغ</th><th>دسته</th><th>توضیح</th></tr></thead><tbody>{entries.slice(0, 4).map((entry, index) => <tr key={index}><td>{formatDate(entry.date)}</td><td>{TRANSACTION_TYPES[entry.type]}</td><td><Money amount={Math.round(entry.amount * rate)} /></td><td>{[entry.category, entry.sub].filter(Boolean).join(" › ") || "—"}</td><td>{entry.note.slice(0, 40) || "—"}</td></tr>)}</tbody></table></div>
      <p className="hint">{number.format(count("expense"))} هزینه (<Money amount={sum("expense")} compact />)، {number.format(count("income"))} درآمد (<Money amount={sum("income")} compact />){count("transfer") > 0 && `، ${number.format(count("transfer"))} انتقال`}.{lost > 0 && ` ${number.format(lost)} ردیف کنار می‌ماند:${skipped.date ? ` ${number.format(skipped.date)} بدون تاریخ خوانا` : ""}${skipped.amount ? ` ${number.format(skipped.amount)} بدون مبلغ` : ""}${skipped.transfer ? ` ${number.format(skipped.transfer)} انتقال بدون حساب مقصد` : ""}.`} حساب و دسته‌ای که نداری ساخته می‌شود و ردیف تکراری دوباره اضافه نمی‌شود.</p></div>
      : <p className="message is-warning field--wide" role="status">هنوز ردیفی خوانده نشد. ستون تاریخ و مبلغ را پایین انتخاب کن.</p>}
    <details className="columns-choice field--wide" open={guess.columns.date === undefined || !entries.length || undefined}><summary>ستون‌ها درست نیستند؟</summary><div className="form">
      {MAIN.map(select)}{OTHERS.filter((field) => (more || guess.columns[field] !== undefined) && (field !== "sub" || book?.extended)).map(select)}
      {!more && <button type="button" className="text-link field--wide" onClick={() => setMore(true)}>ستون‌های دیگر (واریز و برداشت جدا، زیردسته، برچسب…)</button>}
    </div></details>
    {error && <p className="message is-error" role="alert">{error}{part > 0 && " چیزهای واردشده حفظ شده‌اند؛ دوباره بزنی، بقیه اضافه می‌شود."}</p>}
    <footer className="form__footer"><AppButton icon="upload" disabled={busy || !entries.length || !book}>{busy ? `در حال وارد کردن… ${number.format(Math.round(part * 100))}٪` : `${number.format(entries.length)} تراکنش را بیاور`}</AppButton></footer>
  </form></Dialog>;
}
