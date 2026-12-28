import { isMissing, must, UserError } from "@/lib/errors";
import { currentUserId, fetchAll } from "@/lib/finance";
import { ASSETS } from "@/lib/investments";
import { createClient } from "@/lib/supabase/client";
import { addJalaliMonths, toIso } from "@/lib/dates";
import { stableId } from "@/lib/ids";
import { unzip } from "@/lib/zip";

type Row = Record<string, unknown>;
// Parents first, so every reference exists by the time it is written.
const TABLES = ["accounts", "categories", "recurring_transactions", "transactions", "budgets", "goals", "goal_contributions", "installments", "installment_payments", "investments", "investment_transactions", "people", "person_entries", "cheques"] as const;
type Table = (typeof TABLES)[number];
export type Backup = { app: "finely"; version: 1; exported_at: string; user_id: string; settings: Row | null; tables: Record<Table, Row[]> };
const REFERENCES: Partial<Record<Table, Record<string, Table>>> = {
  recurring_transactions: { account_id: "accounts", to_account_id: "accounts", category_id: "categories" }, transactions: { account_id: "accounts", to_account_id: "accounts", category_id: "categories", recurring_id: "recurring_transactions" }, budgets: { category_id: "categories" }, goal_contributions: { goal_id: "goals" },
  installment_payments: { installment_id: "installments" }, investment_transactions: { investment_id: "investments" }, person_entries: { person_id: "people", account_id: "accounts" }, categories: { parent_id: "categories" }, cheques: { account_id: "accounts", category_id: "categories" },
};
/** Columns that are unique besides the id: a row that already exists under another id is reused, not duplicated. */
const NATURAL: Partial<Record<Table, string[]>> = { categories: ["name", "category_type"], people: ["name"], budgets: ["category_id"], installment_payments: ["installment_id", "installment_number"], investments: ["asset_type", "asset_code"], transactions: ["recurring_id", "recurring_on"] };
const SETTINGS = "currency_code,calendar_type,week_start_day,theme";

const readTable = async (table: Table) => {
  const db = createClient();
  try { return await fetchAll<Row>((from, to) => db.from(table).select("*", { count: "exact" }).order("id").range(from, to)); }
  catch (error) { if (isMissing(error)) return []; throw error; } // a table from a migration that is not applied yet
};
export async function createBackup(): Promise<Backup> {
  const user_id = await currentUserId(); const rows = await Promise.all(TABLES.map(readTable));
  return { app: "finely", version: 1, exported_at: new Date().toISOString(), user_id, settings: must(await createClient().from("user_settings").select(SETTINGS).eq("user_id", user_id).maybeSingle()), tables: Object.fromEntries(TABLES.map((table, index) => [table, rows[index].map((row) => { const copy = { ...row }; delete copy.user_id; delete copy.updated_at; return copy; })])) as Backup["tables"] };
}

/** Adds and overwrites, never deletes. Safe to run again if the connection drops half way. */
export async function restoreBackup(backup: Backup, onStep: (done: number, total: number) => void) {
  const db = createClient(); const user_id = await currentUserId(); const own = backup.user_id === user_id; const ids = new Map<string, string>();
  const total = TABLES.reduce((sum, table) => sum + (backup.tables[table]?.length ?? 0), 0); let done = 0;
  for (const table of TABLES) {
    const rows = [...backup.tables[table] ?? []]; if (!rows.length) continue;
    if (table === "categories") rows.sort((a, b) => Number(Boolean(a.parent_id)) - Number(Boolean(b.parent_id))); // a subcategory needs its parent to be there
    const natural = NATURAL[table]; const keyOf = (row: Row) => natural!.map((column) => String(row[column])).join("\u0000");
    // Most transactions belong to no recurring rule, so an incomplete key matches nothing.
    const complete = (row: Row) => Boolean(natural?.every((column) => row[column] !== null && row[column] !== undefined));
    const existing = new Map(rows.some(complete) ? (await readTable(table)).filter(complete).map((row) => [keyOf(row), String(row.id)]) : []);
    const ready: Row[] = [];
    for (const source of rows) {
      const row: Row = { ...source, user_id };
      for (const [column, parent] of Object.entries(REFERENCES[table] ?? {})) if (row[column]) row[column] = ids.get(`${parent}/${row[column]}`) ?? null;
      row.id = (complete(row) ? existing.get(keyOf(row)) : undefined) ?? (own ? source.id : await stableId(`${user_id}/${table}/${source.id}`));
      ids.set(`${table}/${source.id}`, String(row.id)); ready.push(row);
    }
    // PostgREST fills a batch with the same columns for every row, so rows of different shapes go separately.
    const shapes = new Map<string, Row[]>(); for (const row of ready) { const shape = Object.keys(row).sort().join(); shapes.set(shape, [...shapes.get(shape) ?? [], row]); }
    for (const group of shapes.values()) for (let start = 0; start < group.length; start += 500) {
      const batch = group.slice(start, start + 500); must(await db.from(table).upsert(batch, { onConflict: "id" })); done += batch.length; onStep(done, total);
    }
  }
  if (backup.settings) { const { currency_code, calendar_type, week_start_day, theme } = backup.settings; must(await db.from("user_settings").upsert({ user_id, currency_code, calendar_type, week_start_day, theme }, { onConflict: "user_id" })); }
}

type Desktop = {
  accounts: { id: string; name: string; color?: string; icon?: string; createdAt?: string }[]; categories: { id: string; name: string; type: "income" | "expense"; color?: string; icon?: string; budget?: number; rollover?: boolean }[];
  transactions: { id: string; amount: number; type: "income" | "expense" | "transfer"; category: string; date: string; note?: string; tags?: string[]; accountId?: string; toAccountId?: string; createdAt?: string }[];
  goals: { id: string; name: string; targetAmount: number; currentAmount: number; color?: string; deadline?: string; notes?: string; createdAt: string }[];
  installments: { id: string; name: string; creditor?: string; monthlyAmount: number; totalInstallments: number; startDate: string; payments?: { installmentNumber: number; dueDate: string; paidDate?: string; amount: number; isPaid: boolean }[]; notes?: string; color?: string; createdAt?: string }[];
  investments: { id: string; assetId: string; transactions?: { id: string; type: "buy" | "sell"; quantity: number; date: string; note?: string; valueTomanAtTime?: number; createdAt?: string }[]; createdAt?: string }[];
  settings: { currency?: string };
};
export type ParsedFile = { kind: "web"; backup: Backup } | { kind: "desktop"; data: Desktop; currency: string };

export async function parseFile(file: File): Promise<ParsedFile> {
  const zip = new Uint8Array(await file.slice(0, 2).arrayBuffer()); const isZip = zip[0] === 0x50 && zip[1] === 0x4b;
  if (!isZip) {
    let parsed: Partial<Backup> | null = null; try { parsed = JSON.parse(await file.text()) as Partial<Backup>; } catch { /* reported below */ }
    if (parsed?.app !== "finely" || !parsed.tables || typeof parsed.user_id !== "string") throw new UserError("این فایل پشتیبان Finely نیست.");
    if (parsed.version !== 1) throw new UserError("این پشتیبان با نسخهٔ تازه‌تری از Finely ساخته شده است.");
    return { kind: "web", backup: parsed as Backup };
  }
  const files = new Map([...await unzip(file, (name) => name.endsWith(".json"))].map(([name, content]) => [name.split("/").pop()!, content]));
  const read = <T,>(name: string, fallback: T): T => {
    const raw = files.get(`${name}.json`); if (!raw) return fallback;
    let value: unknown; try { value = JSON.parse(raw); } catch { throw new UserError(`فایل ${name}.json در این پشتیبان خراب است.`); }
    if (value && typeof value === "object" && "__finelyVault" in value) throw new UserError("این پشتیبان رمزنگاری شده است. در برنامهٔ دسکتاپ رمزنگاری را خاموش کن و دوباره پشتیبان بگیر.");
    if (Array.isArray(value) !== Array.isArray(fallback)) return fallback;
    return value as T;
  };
  if (!files.has("transactions.json") && !files.has("accounts.json")) throw new UserError("در این ZIP دادهٔ Finely پیدا نشد.");
  const data: Desktop = { accounts: read("accounts", []), categories: read("categories", []), transactions: read("transactions", []), goals: read("goals", []), installments: read("installments", []), investments: read("investments", []), settings: read("settings", {}) };
  return { kind: "desktop", data, currency: data.settings.currency ?? "USD" };
}

const day = (value?: string) => { if (!value) return null; if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value; const date = new Date(value); return Number.isNaN(date.getTime()) ? null : toIso(date); };
const time = (value?: string) => value && !Number.isNaN(Date.parse(value)) ? new Date(value).toISOString() : new Date().toISOString();
const colour = (value?: string) => /^#[0-9a-f]{6}$/i.test(value ?? "") ? value! : "#8a93a3";
const text = (value: string | undefined, length: number) => (value ?? "").trim().slice(0, length);
const ICONS: Record<string, string> = { briefcase: "briefcase", "code-2": "laptop", laptop: "laptop", "trending-up": "trend", gift: "gift", "dollar-sign": "cash", utensils: "food", coffee: "food", car: "car", "shopping-bag": "cart", "shopping-cart": "cart", home: "home", film: "smile", heart: "heart", "book-open": "book", zap: "receipt", plane: "plane", dumbbell: "gym", shirt: "shirt", "more-horizontal": "tag" };

/** `rate` is how many rial one unit of the desktop app's currency is worth. Investments were always kept in toman there. */
export function fromDesktop(data: Desktop, rate: number): { backup: Backup; skipped: number } {
  let skipped = 0; const money = (value: number) => Math.round(Number(value) * rate) || 0; const now = new Date().toISOString();
  const tables = Object.fromEntries(TABLES.map((table) => [table, []])) as unknown as Backup["tables"];
  tables.accounts = data.accounts.map((item) => ({ id: item.id, name: text(item.name, 80) || "حساب", account_type: /cash|نقد/i.test(item.name) || item.icon === "wallet" ? "cash" : "bank", color: colour(item.color), opening_balance: 0, created_at: time(item.createdAt) }));
  // Two desktop categories may share a name; here they become one.
  const names = new Map<string, string>(); const merged = new Map<string, string>();
  data.categories.forEach((item, sort_order) => {
    const name = text(item.name, 80) || "دسته"; const key = `${item.type}/${name}`; const first = names.get(key); merged.set(item.id, first ?? item.id); if (first) return;
    names.set(key, item.id); tables.categories.push({ id: item.id, name, category_type: item.type, color: colour(item.color), icon: ICONS[item.icon ?? ""] ?? null, sort_order, archived_at: null });
    if (item.type === "expense" && money(item.budget ?? 0) > 0) tables.budgets.push({ id: item.id, category_id: item.id, monthly_limit: money(item.budget!), rollover: Boolean(item.rollover), starts_on: "2000-01-01" });
  });
  const accounts = new Set(data.accounts.map((item) => item.id)); const known = (id?: string) => id && accounts.has(id) ? id : null;
  for (const item of data.transactions) {
    const amount = money(item.amount); const date = day(item.date); const from = known(item.accountId); const to = known(item.toAccountId); const transfer = item.type === "transfer";
    if (amount <= 0 || !date || (transfer && (!from || !to || from === to))) { skipped++; continue; }
    tables.transactions.push({ id: item.id, transaction_type: item.type, amount, occurred_on: date, category_id: transfer ? null : merged.get(item.category) ?? null, account_id: from, to_account_id: transfer ? to : null, note: text(item.note, 1000), tags: (item.tags ?? []).map((tag) => text(tag, 40)).filter(Boolean), created_at: time(item.createdAt) });
  }
  for (const item of data.goals) {
    const target_amount = money(item.targetAmount); if (target_amount <= 0) { skipped++; continue; }
    tables.goals.push({ id: item.id, name: text(item.name, 100) || "هدف", target_amount, target_date: day(item.deadline), color: colour(item.color), note: text(item.notes, 1000), created_at: time(item.createdAt) });
    if (money(item.currentAmount) > 0) tables.goal_contributions.push({ id: item.id, goal_id: item.id, amount: money(item.currentAmount), occurred_on: day(item.createdAt) ?? toIso(new Date()), note: "" });
  }
  for (const item of data.installments) {
    const monthly_amount = money(item.monthlyAmount); const start_on = day(item.startDate); const total_installments = Math.round(item.totalInstallments);
    if (monthly_amount <= 0 || !start_on || total_installments < 1) { skipped++; continue; }
    tables.installments.push({ id: item.id, name: text(item.name, 100) || "قسط", creditor: text(item.creditor, 200) || null, monthly_amount, total_installments, total_amount: monthly_amount * total_installments, start_on, note: text(item.notes, 1000), color: colour(item.color), created_at: time(item.createdAt) });
    for (const payment of item.payments ?? []) if (payment.isPaid && payment.installmentNumber >= 1) { const due = day(payment.dueDate) ?? addJalaliMonths(start_on, payment.installmentNumber - 1); tables.installment_payments.push({ id: `${item.id}/${payment.installmentNumber}`, installment_id: item.id, installment_number: payment.installmentNumber, due_on: due, amount: money(payment.amount) || monthly_amount, paid_on: day(payment.paidDate) ?? due }); }
  }
  for (const item of data.investments) {
    const asset = ASSETS.find((entry) => entry.code === item.assetId);
    tables.investments.push({ id: item.id, asset_type: asset?.type ?? "other", asset_code: text(item.assetId, 30) || "other", asset_name: asset?.name ?? item.assetId, created_at: time(item.createdAt) });
    for (const trade of item.transactions ?? []) { const date = day(trade.date); if (!(trade.quantity > 0) || !date) { skipped++; continue; } tables.investment_transactions.push({ id: trade.id, investment_id: item.id, transaction_type: trade.type, quantity: trade.quantity, amount_paid: trade.valueTomanAtTime ? Math.round(trade.valueTomanAtTime * 10) : null, occurred_on: date, note: text(trade.note, 1000), created_at: time(trade.createdAt) }); }
  }
  return { backup: { app: "finely", version: 1, exported_at: now, user_id: "desktop", settings: null, tables }, skipped };
}
