import { createClient } from "@/lib/supabase/client";
import { must, UserError } from "@/lib/errors";

export type TransactionType = "income" | "expense" | "transfer";
export type Transaction = { id: string; transaction_type: TransactionType; amount: number; occurred_on: string; note: string; account_id: string | null; to_account_id: string | null; category_id: string | null };
export type Account = { id: string; name: string; account_type: string; color: string; opening_balance: number; archived_at: string | null };
export type Category = { id: string; name: string; category_type: "income" | "expense"; color: string; archived_at: string | null };
export type Budget = { id: string; category_id: string; monthly_limit: number };
export type Ledger = { transactions: Transaction[]; accounts: Account[]; categories: Category[] };

export const ACCOUNT_TYPES: Record<string, string> = { bank: "بانک", cash: "نقدی", wallet: "کیف پول", credit: "اعتباری", other: "سایر" };
export const TRANSACTION_TYPES: Record<TransactionType, string> = { expense: "هزینه", income: "درآمد", transfer: "انتقال" };
export const NO_CATEGORY = "بدون دسته";

type Page = PromiseLike<{ data: unknown; error: { message: string; code?: string } | null; count: number | null }>;
/** The API caps every response (1,000 rows by default), so totals must page until the exact count is reached. */
export async function fetchAll<T>(page: (from: number, to: number) => Page) {
  const rows: T[] = [];
  for (;;) {
    const result = await page(rows.length, rows.length + 999);
    const batch = (must(result) ?? []) as T[];
    rows.push(...batch);
    if (!batch.length || rows.length >= (result.count ?? 0)) return rows;
  }
}

/** Archived accounts and categories are included: old transactions still need their names. */
export async function loadLedger(): Promise<Ledger> {
  const db = createClient();
  const exact = { count: "exact" } as const;
  const [transactions, accounts, categories] = await Promise.all([
    fetchAll<Transaction>((from, to) => db.from("transactions").select("id,transaction_type,amount,occurred_on,note,account_id,to_account_id,category_id", exact).order("occurred_on", { ascending: false }).order("created_at", { ascending: false }).order("id").range(from, to)),
    fetchAll<Account>((from, to) => db.from("accounts").select("id,name,account_type,color,opening_balance,archived_at", exact).order("created_at").order("id").range(from, to)),
    fetchAll<Category>((from, to) => db.from("categories").select("id,name,category_type,color,archived_at", exact).order("sort_order").order("name").order("id").range(from, to)),
  ]);
  return { transactions, accounts, categories };
}
export async function loadBudgets() {
  const db = createClient();
  return fetchAll<Budget>((from, to) => db.from("budgets").select("id,category_id,monthly_limit", { count: "exact" }).order("created_at").order("id").range(from, to));
}

export const active = <T extends { archived_at: string | null }>(items: T[]) => items.filter((item) => !item.archived_at);
export const byId = <T extends { id: string }>(items: T[]) => new Map(items.map((item) => [item.id, item]));
/** White is the database default for "no colour chosen" and would vanish on a card. */
export const swatch = (color?: string | null) => !color || color.toLowerCase() === "#ffffff" ? "#8a93a3" : color;

export function totals(rows: Transaction[]) {
  let income = 0; let expense = 0;
  for (const row of rows) { if (row.transaction_type === "income") income += Number(row.amount); else if (row.transaction_type === "expense") expense += Number(row.amount); }
  return { income, expense, net: income - expense };
}

export function balances({ transactions, accounts }: Pick<Ledger, "transactions" | "accounts">) {
  const result = new Map(accounts.map((account) => [account.id, Number(account.opening_balance)]));
  let unassigned = 0;
  const add = (id: string | null, amount: number) => { if (id && result.has(id)) result.set(id, result.get(id)! + amount); else unassigned += amount; };
  for (const row of transactions) {
    const amount = Number(row.amount);
    if (row.transaction_type === "income") add(row.account_id, amount);
    else add(row.account_id, -amount);
    if (row.transaction_type === "transfer") add(row.to_account_id, amount);
  }
  const total = active(accounts).reduce((sum, account) => sum + result.get(account.id)!, unassigned);
  return { byAccount: result, total };
}

export function sumByCategory(rows: Transaction[], type: "income" | "expense", categories: Category[]) {
  const names = byId(categories); const sums = new Map<string, number>();
  for (const row of rows) if (row.transaction_type === type) sums.set(row.category_id ?? "", (sums.get(row.category_id ?? "") ?? 0) + Number(row.amount));
  const all = [...sums.values()].reduce((a, b) => a + b, 0);
  return [...sums].map(([id, amount]) => ({ id, amount, name: names.get(id)?.name ?? NO_CATEGORY, color: swatch(names.get(id)?.color), share: amount / all * 100 })).sort((a, b) => b.amount - a.amount);
}

export async function currentUserId() {
  const { data: { user } } = await createClient().auth.getUser();
  if (!user) throw new UserError("نشستت منقضی شده است. دوباره وارد شو.");
  return user.id;
}

const DEFAULT_CATEGORIES: [string, "income" | "expense", string][] = [
  ["خوراک و رستوران", "expense", "#f47230"], ["خرید روزانه", "expense", "#f2a600"], ["حمل‌ونقل", "expense", "#257de0"], ["خانه و اجاره", "expense", "#00b894"], ["قبض و اشتراک", "expense", "#6a4ce2"], ["سلامت", "expense", "#ec4647"], ["تفریح", "expense", "#ee7fac"], ["آموزش", "expense", "#008a17"], ["سایر هزینه‌ها", "expense", "#8a93a3"],
  ["حقوق", "income", "#008a17"], ["درآمد آزاد", "income", "#257de0"], ["سایر درآمدها", "income", "#8a93a3"],
];
/** Gives a new user something to record the first transaction against. Only fills whichever list is empty. */
export async function seedDefaults() {
  const db = createClient(); const user_id = await currentUserId();
  const [accounts, categories] = await Promise.all([db.from("accounts").select("id").is("archived_at", null).limit(1), db.from("categories").select("id").is("archived_at", null).limit(1)]);
  // Lists sort by created_at, so the bank card needs an earlier one than cash to stay first.
  const at = (offset: number) => new Date(Date.now() + offset).toISOString();
  if (!must(accounts)?.length) must(await db.from("accounts").insert([{ user_id, name: "کارت بانکی", account_type: "bank", color: "#257de0", created_at: at(-1000) }, { user_id, name: "نقدی", account_type: "cash", color: "#008a17", created_at: at(0) }]));
  if (!must(categories)?.length) must(await db.from("categories").upsert(DEFAULT_CATEGORIES.map(([name, category_type, color], sort_order) => ({ user_id, name, category_type, color, sort_order, archived_at: null })), { onConflict: "user_id,name,category_type" }));
}
