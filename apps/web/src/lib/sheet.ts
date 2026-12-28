import { jalaliDay, JALALI_MONTHS, shiftDay } from "@/lib/dates";
import { UserError } from "@/lib/errors";
import type { TransactionType } from "@/lib/finance";
import { unzip } from "@/lib/zip";

/** A table read from a file: every cell as text, real spreadsheet dates as YYYY-MM-DD. */
export type Sheet = string[][];
const latin = (text: string) => text.replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x6f0)).replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660));
/** One spelling for comparing names: Arabic letters, half-spaces and capitals make no difference. */
export const plainName = (text: string) => latin(text).replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/[\u200c\u200e\u200f\s]+/g, " ").trim().toLowerCase();

// ---- Reading ----
const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const unescape = (text: string) => text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, decimal, name) => { const code = hex ? parseInt(hex, 16) : Number(decimal); return name ? ENTITIES[name] ?? all : code <= 0x10ffff ? String.fromCodePoint(code) : ""; });
// Some programs write every tag with a prefix, as in <x:row>.
const tag = (name: string) => new RegExp(`<(?:\\w+:)?${name}(\\s[^>]*?)?(?:/>|>([\\s\\S]*?)</(?:\\w+:)?${name}>)`, "g");
const attribute = (attributes = "", name: string) => attributes.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1];
const texts = (xml: string) => [...xml.replace(tag("rPh"), "").matchAll(tag("t"))].map((match) => unescape(match[2] ?? "")).join("");
const columnOf = (reference: string) => [...reference.replace(/\d+$/, "")].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1;

async function readXlsx(file: Blob): Promise<Sheet> {
  const files = await unzip(file, (name) => /^xl\/(?:workbook|styles|sharedStrings|worksheets\/[^/]+)\.xml$/i.test(name)); const part = (name: string) => [...files].find(([path]) => path.toLowerCase() === `xl/${name}`.toLowerCase())?.[1] ?? "";
  const sheets = [...files].filter(([path]) => /worksheets\//i.test(path)); if (!sheets.length) throw new UserError("در این فایل جدولی پیدا نشد.");
  const shared = [...part("sharedStrings.xml").matchAll(tag("si"))].map((match) => texts(match[2] ?? "")); const styles = part("styles.xml"); const shift = /date1904="(?:1|true)"/.test(part("workbook.xml")) ? 1462 : 0;
  const custom = new Map([...styles.matchAll(tag("numFmt"))].map((match) => [Number(attribute(match[1], "numFmtId")), unescape(attribute(match[1], "formatCode") ?? "")]));
  const isDate = (id: number) => custom.has(id) ? /[yd]/i.test(custom.get(id)!.replace(/\[[^\]]*\]|"[^"]*"|\\./g, "")) : (id >= 14 && id <= 17) || id === 22 || (id >= 27 && id <= 36) || (id >= 50 && id <= 58);
  const dates = [...(styles.match(/<(?:\w+:)?cellXfs[\s\S]*?<\/(?:\w+:)?cellXfs>/)?.[0] ?? "").matchAll(/<(?:\w+:)?xf\s([^>]*)>/g)].map((match) => isDate(Number(attribute(match[1], "numFmtId"))));
  const read = (xml: string) => [...xml.matchAll(tag("row"))].map((row) => {
    const cells: string[] = []; let next = 0;
    for (const [, attributes, inner = ""] of (row[2] ?? "").matchAll(tag("c"))) {
      const reference = attribute(attributes, "r"); const at = reference ? columnOf(reference) : next; next = at + 1; if (at > 200) continue;
      const type = attribute(attributes, "t"); const raw = unescape([...inner.matchAll(tag("v"))][0]?.[2] ?? "");
      cells[at] = type === "s" ? shared[Number(raw)] ?? "" : type === "inlineStr" ? texts(inner) : raw && (!type || type === "n") && dates[Number(attribute(attributes, "s") ?? 0)] ? fromSerial(Number(raw) + shift) : raw;
    }
    return Array.from(cells, (cell) => (cell ?? "").trim());
  });
  // The one with the most rows is the list; the others are usually totals and charts.
  return sheets.map(([, xml]) => read(xml)).reduce((a, b) => b.length > a.length ? b : a);
}
const fromSerial = (days: number) => days >= 1 && days < 2_958_466 ? shiftDay("1899-12-30", Math.floor(days)) : "";

function readCsv(text: string): Sheet {
  const first = text.split(/\r?\n/).slice(0, 5).join("\n"); const separator = [",", ";", "\t", "|"].map((mark) => [mark, first.split(mark).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: Sheet = []; let row: string[] = []; let cell = ""; let quoted = false;
  for (let at = 0; at < text.length; at++) {
    const letter = text[at];
    if (quoted) { if (letter !== '"') cell += letter; else if (text[at + 1] === '"') { cell += '"'; at++; } else quoted = false; }
    else if (letter === '"' && !cell.trim()) { quoted = true; cell = ""; }
    else if (letter === separator) { row.push(cell.trim()); cell = ""; }
    else if (letter === "\n") { row.push(cell.trim()); rows.push(row); row = []; cell = ""; }
    else cell += letter;
  }
  if (cell || row.length) rows.push([...row, cell.trim()]);
  return rows;
}
/** What many Iranian banks call Excel is a web page with a table. */
const readHtml = (text: string): Sheet => [...text.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((row) => [...row[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((cell) => unescape(cell[1].replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim()));

export async function readSheet(file: Blob): Promise<Sheet> {
  if (file.size > 25_000_000) throw new UserError("این فایل خیلی بزرگ است. به چند فایل کوچک‌تر تقسیمش کن.");
  const bytes = new Uint8Array(await file.arrayBuffer()); let rows: Sheet;
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) rows = await readXlsx(file);
  else if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new UserError("این فایل اکسل قدیمی (xls) است، یا رمز دارد. بازش کن، بدون رمز با فرمت xlsx یا CSV ذخیره کن و دوباره بیاور.");
  else {
    let text: string; if (bytes[0] === 0xff && bytes[1] === 0xfe) text = new TextDecoder("utf-16le").decode(bytes); else try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { text = new TextDecoder("windows-1256").decode(bytes); }
    rows = /<table[\s>]/i.test(text.slice(0, 200_000)) ? readHtml(text) : readCsv(text.replace(/^\ufeff/, ""));
  }
  // A formula guard some programs put in front of a text, ours included.
  rows = rows.map((row) => row.map((cell) => cell.replace(/^'(?=[=+\-@])/, ""))).filter((row) => row.some(Boolean)); if (rows.length < 2 || !rows.some((row) => row.length > 1)) throw new UserError("در این فایل جدولی پیدا نشد.");
  return rows;
}

// ---- Understanding ----
export const FIELDS = { date: "تاریخ", amount: "مبلغ", income: "مبلغ واریز", expense: "مبلغ برداشت", type: "نوع (هزینه یا درآمد)", category: "دسته", sub: "زیردسته", account: "حساب", to: "به حساب (انتقال)", note: "توضیح", tags: "برچسب" } as const;
export type FieldName = keyof typeof FIELDS;
export type Columns = Partial<Record<FieldName, number>>;
const IN = /واریز|درآمد|دریافت|بستانکار|ورودی|income|credit|deposit/; const OUT = /برداشت|هزینه|خرج|پرداخت|بدهکار|خروجی|expense|debit|withdraw/;
// The first that fits wins, so the narrow ones come before the wide ones.
const NAMES: [FieldName, RegExp][] = [["to", /به حساب|مقصد|to account/], ["sub", /زیر ?دسته|زیر ?گروه|sub ?category/], ["type", /نوع|^type|transaction type/], ["income", IN], ["expense", OUT], ["amount", /مبلغ|قیمت|مقدار|amount|price|sum/], ["date", /تاریخ|^روز$|date/], ["category", /دسته|گروه|سرفصل|موضوع|category/], ["account", /حساب|کارت|بانک|منبع|کیف|account|wallet/], ["note", /توضیح|شرح|یادداشت|عنوان|بابت|note|description|title|memo/], ["tags", /برچسب|تگ|tag|label/]];
function fieldOf(header: string): FieldName | undefined { const name = plainName(header); if (!name || name.length > 40) return; return IN.test(name) && OUT.test(name) ? "type" : NAMES.find(([, pattern]) => pattern.test(name))?.[0]; }

/** Which row names the columns, and what each column holds. -1 when no row looks like names. */
export function guessColumns(sheet: Sheet): { header: number; columns: Columns } {
  let best = { header: -1, columns: {} as Columns };
  sheet.slice(0, 25).forEach((row, header) => {
    const columns: Columns = {}; row.forEach((cell, index) => { const field = fieldOf(cell); if (field && columns[field] === undefined) columns[field] = index; });
    if (Object.keys(columns).length > Math.max(1, Object.keys(best.columns).length)) best = { header, columns };
  });
  return best;
}
/** Rial when the file says so anywhere near its head, toman when it says that. */
export function guessUnit(sheet: Sheet) { const head = sheet.slice(0, 25).flat().join(" "); return /ریال|ريال|rial|irr/i.test(head) ? "IRR" as const : /تومان|تومن|toman|irt/i.test(head) ? "IRT" as const : null; }

/** Dates the way people and programs write them. A year from 1300 to 1499 is Jalali. */
export function readDay(value: string): string | null {
  const text = plainName(value); const make = (year: number, month: number, day: number) => {
    if (year < 100) year += year < 50 ? 1400 : 1300; if (year >= 1300 && year < 1500) return jalaliDay(year, month, day); if (year < 1970 || year > 2100) return null;
    const date = new Date(Date.UTC(year, month - 1, day)); return date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date.toISOString().slice(0, 10) : null;
  };
  let match = text.match(/(?<!\d)(\d{4})[/.\-](\d{1,2})[/.\-](\d{1,2})(?!\d)/); if (match) return make(Number(match[1]), Number(match[2]), Number(match[3]));
  match = text.match(/(?<!\d)(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})(?!\d)/); if (match) return make(Number(match[3]), Number(match[2]), Number(match[1])) ?? make(Number(match[3]), Number(match[1]), Number(match[2]));
  match = text.match(/^(\d{2})[/.\-](\d{1,2})[/.\-](\d{1,2})(?!\d)/); if (match) return make(Number(match[1]), Number(match[2]), Number(match[3]));
  match = text.match(/^(1[34]\d{2}|20\d{2})(\d{2})(\d{2})$/); if (match) return make(Number(match[1]), Number(match[2]), Number(match[3]));
  match = text.match(/(\d{1,2})\s*([^\d\s]+)(?:\s*ماه)?\s*،?\s*(\d{2,4})/); if (match) { const month = JALALI_MONTHS.indexOf(match[2].replace("امرداد", "مرداد")) + 1; return month ? make(Number(match[3]), month, Number(match[1])) : null; }
  return /^\d{5}(?:\.\d+)?$/.test(text) && Number(text) > 36_000 && Number(text) < 73_000 ? fromSerial(Number(text)) : null;
}
/** A number with its sign, whatever separators and units surround it. Null for no number at all. */
export function readNumber(value: string): number | null {
  let text = latin(value).replace(/[−–]/g, "-").replace(/[\s٬،,\u200c\u200e\u200f]/g, "").replace(/٫/g, "."); if (/^-?\d{1,3}(?:\.\d{3}){2,}$/.test(text)) text = text.replaceAll(".", "");
  const match = text.match(/\d+(?:\.\d+)?(?:e\+?\d+)?/i); if (!match) return null; const amount = Number(match[0]);
  return /^\(.*\)$/.test(text) || text.includes("-") ? -amount : amount;
}

export type Entry = { type: TransactionType; /** In the unit of the file. */ amount: number; date: string; category: string; sub: string; account: string; to: string; note: string; tags: string[] };
/** Turns the rows under the header into entries. `kind` is what a row counts as when neither a column nor a sign says it. */
export function readEntries(sheet: Sheet, header: number, columns: Columns, kind: "income" | "expense") {
  // `assumed` counts the rows that only have `kind` to go by.
  const entries: Entry[] = []; const skipped = { date: 0, amount: 0, transfer: 0 }; let assumed = 0; const rows = sheet.slice(header + 1); const cell = (row: string[], field: FieldName) => columns[field] === undefined ? "" : row[columns[field]] ?? "";
  const signed = columns.type === undefined && rows.some((row) => (readNumber(cell(row, "amount")) ?? 0) < 0);
  for (const row of rows) {
    const date = readDay(cell(row, "date")); if (!date) { skipped.date++; continue; }
    const income = readNumber(cell(row, "income")); const expense = readNumber(cell(row, "expense")); const plain = readNumber(cell(row, "amount")); const word = plainName(cell(row, "type"));
    const amount = income || expense || plain; if (!amount) { skipped.amount++; continue; }
    const type: TransactionType = income ? "income" : expense ? "expense" : /انتقال|جابه ?جا|transfer/.test(word) ? "transfer" : word && IN.test(word) ? "income" : word && OUT.test(word) ? "expense" : amount < 0 ? "expense" : signed ? "income" : kind;
    if (!signed && type === kind && !income && !expense && amount > 0 && !(word && (IN.test(word) || OUT.test(word)))) assumed++;
    const text = (field: FieldName, length: number) => cell(row, field).replace(/\s+/g, " ").trim().slice(0, length); const account = text("account", 80); const to = text("to", 80);
    if (type === "transfer" && (!to || !account || plainName(to) === plainName(account))) { skipped.transfer++; continue; }
    entries.push({ type, amount: Math.abs(amount), date, category: type === "transfer" ? "" : text("category", 80), sub: type === "transfer" ? "" : text("sub", 80), account, to: type === "transfer" ? to : "", note: text("note", 1000), tags: [...new Set(text("tags", 1000).split(/[,،;|#]/).map((item) => item.trim().slice(0, 40)).filter(Boolean))].slice(0, 20) });
  }
  return { entries, skipped, assumed };
}
