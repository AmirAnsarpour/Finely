import { byId, NO_CATEGORY, TRANSACTION_TYPES, type Book, type Transaction } from "@/lib/finance";
import { askApp, inApp } from "@/lib/native";

export function saveFile(name: string, content: string, type: string) {
  // A window inside an app cannot download, so the app asks where the file should go.
  if (inApp()) { const bytes = new TextEncoder().encode(content); let text = ""; for (let at = 0; at < bytes.length; at += 32_768) text += String.fromCharCode(...bytes.subarray(at, at + 32_768)); void askApp("save", { name, type, data: btoa(text) }); return; }
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a"); link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
// A leading = + - @ would run as a formula in a spreadsheet.
const cell = (value: string) => `"${(/^[=+\-@\t]/.test(value) ? `'${value}` : value).replaceAll('"', '""')}"`;
export function downloadCsv(name: string, rows: Transaction[], book: Pick<Book, "accounts" | "categories">, formatDate: (date: string) => string) {
  const accounts = byId(book.accounts); const categories = byId(book.categories); const account = (id: string | null) => accounts.get(id ?? "")?.name ?? "";
  const lines = [["تاریخ", "تاریخ میلادی", "نوع", "دسته", "حساب", "به حساب", "یادداشت", "برچسب‌ها", "مبلغ (ریال)"], ...rows.map((row) => [formatDate(row.occurred_on), row.occurred_on, TRANSACTION_TYPES[row.transaction_type], row.transaction_type === "transfer" ? "" : categories.get(row.category_id ?? "")?.name ?? NO_CATEGORY, account(row.account_id), account(row.to_account_id), row.note, row.tags.join("، "), String(row.amount)])];
  saveFile(name, "\ufeff" + lines.map((line) => line.map(cell).join(",")).join("\r\n"), "text/csv;charset=utf-8");
}
