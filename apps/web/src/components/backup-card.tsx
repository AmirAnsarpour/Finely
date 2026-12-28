"use client";

import { useRef, useState } from "react";
import { Card, Dialog } from "@/components/panel";
import { AppButton, AppInput, Field, toLatinDigits } from "@/components/ui-controls";
import { createBackup, fromDesktop, parseFile, restoreBackup, type ParsedFile } from "@/lib/backup";
import { saveFile } from "@/lib/csv";
import { today } from "@/lib/dates";
import { UserError } from "@/lib/errors";
import { dataChanged, useAction } from "@/lib/hooks";

const number = new Intl.NumberFormat("fa-IR");

export function Backup() {
  const { busy, error, run } = useAction(); const input = useRef<HTMLInputElement>(null); const [file, setFile] = useState<ParsedFile | null>(null); const [result, setResult] = useState("");
  return <Card title="پشتیبان و انتقال" fold="download">
    <p className="hint">یک فایل از همهٔ داده‌هایت بگیر، یا پشتیبان سایت و فایل ZIP برنامهٔ دسکتاپ را وارد کن. فایل رمز ندارد؛ جای امنی نگهش دار. فضاهای مشترک داخلش نیستند، چون مال همهٔ اعضا هستند.</p>
    {error && <p className="message is-error" role="alert">{error}</p>}{result && <p className="message" role="status">{result}</p>}
    <div className="backup__actions"><AppButton icon="download" disabled={busy} onClick={() => void run(async () => { setResult(""); saveFile(`finely-backup-${today()}.json`, JSON.stringify(await createBackup()), "application/json"); })}>گرفتن پشتیبان</AppButton><AppButton variant="soft" icon="upload" disabled={busy} onClick={() => input.current?.click()}>وارد کردن فایل</AppButton></div>
    <input ref={input} type="file" hidden accept=".json,.zip,application/json,application/zip" aria-label="فایل پشتیبان" onChange={(event) => { const chosen = event.target.files?.[0]; event.target.value = ""; if (chosen) void run(async () => { setResult(""); setFile(await parseFile(chosen)); }); }} />
    {file && <ImportDialog file={file} onClose={() => setFile(null)} onDone={(message) => { setFile(null); setResult(message); }} />}
  </Card>;
}

function ImportDialog({ file, onClose, onDone }: { file: ParsedFile; onClose: () => void; onDone: (message: string) => void }) {
  const { busy, error, run } = useAction(); const [part, setPart] = useState(0);
  // The desktop app had many currencies; everything here is stored in rial.
  const fixed = file.kind === "desktop" ? { IRR: 1, IRT: 10 }[file.currency] : 1; const [toman, setToman] = useState("");
  const tables = file.kind === "web" ? file.backup.tables : file.data;
  const counts = [["حساب", tables.accounts], ["دسته", tables.categories], ["تراکنش", tables.transactions], ...("recurring_transactions" in tables ? [["تکرارشونده", tables.recurring_transactions] as const] : []), ["هدف", tables.goals], ...("cheques" in tables ? [["چک", tables.cheques] as const] : []), ...("people" in tables ? [["طلب و بدهی", tables.person_entries] as const] : []), ["قسط", tables.installments], ["دارایی", tables.investments]] as const;
  const start = () => void run(async () => {
    const rate = fixed ?? Number(toman) * 10; if (!(rate > 0)) throw new UserError(`بنویس هر یک ${file.kind === "desktop" ? file.currency : ""} چند تومان است.`);
    const { backup, skipped } = file.kind === "web" ? { backup: file.backup, skipped: 0 } : fromDesktop(file.data, rate);
    await restoreBackup(backup, (done, total) => setPart(done / total * 100)); dataChanged();
    onDone(`وارد شد.${skipped ? ` ${number.format(skipped)} مورد ناقص بود و وارد نشد.` : ""}${backup.settings ? " برای دیدن تنظیمات این پشتیبان، صفحه را تازه کن." : ""}`);
  });
  return <Dialog title={file.kind === "web" ? "بازگرداندن پشتیبان" : "انتقال از برنامهٔ دسکتاپ"} onClose={() => { if (!busy) onClose(); }}>
    <ul className="counts">{counts.map(([label, rows]) => <li key={label}><b>{number.format(rows?.length ?? 0)}</b>{label}</li>)}</ul>
    <p className="hint">این‌ها به داده‌های فعلی‌ات اضافه می‌شوند و چیزی پاک نمی‌شود. موردی که از قبل هست، با نسخهٔ داخل فایل جایگزین می‌شود.</p>
    {fixed === undefined && file.kind === "desktop" && <div className="form"><Field label={`هر ۱ ${file.currency} چند تومان؟`} wide><AppInput inputMode="decimal" dir="ltr" className="input--number" value={toman} onChange={(event) => { const next = toLatinDigits(event.target.value).replace(/[,٬]/g, ""); if (/^\d*\.?\d*$/.test(next)) setToman(next); }} /></Field><p className="hint field--wide">واحد برنامهٔ دسکتاپ {file.currency} بوده و همهٔ مبلغ‌ها با همین نرخ تبدیل می‌شوند. اگر عددها را در واقع به تومان وارد کرده بودی، ۱ بنویس.</p></div>}
    {error && <p className="message is-error" role="alert">{error} چیزهای واردشده حفظ شده‌اند و می‌توانی دوباره بزنی.</p>}
    <footer className="form__footer"><AppButton icon="upload" disabled={busy} onClick={start}>{busy ? `در حال وارد کردن… ${number.format(Math.round(part))}٪` : "وارد کن"}</AppButton></footer>
  </Dialog>;
}
