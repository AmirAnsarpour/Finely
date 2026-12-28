import { readOutbox } from "@/lib/outbox";
import { createClient } from "@/lib/supabase/client";
import { categoryIcon } from "@/lib/category-icon";
import { monthEnd, monthKey, monthStart, type Calendar } from "@/lib/dates";
import { isBusy, isMissing, must, UserError } from "@/lib/errors";
import { fromStart, monthStarts, start } from "@/lib/start";

export type TransactionType = "income" | "expense" | "transfer";
export type Transaction = { id: string; transaction_type: TransactionType; amount: number; occurred_on: string; note: string; tags: string[]; account_id: string | null; to_account_id: string | null; category_id: string | null; /** Set when a recurring rule recorded it. */ recurring_id?: string | null; /** The same on every part of one purchase that was divided over several categories. */ split_id?: string | null };
export type Account = { id: string; name: string; account_type: string; color: string; opening_balance: number; archived_at: string | null };
export type Category = { id: string; name: string; category_type: "income" | "expense"; color: string; icon: string | null; sort_order: number; archived_at: string | null; /** The category this one belongs to: one level, never deeper. */ parent_id?: string | null };
export type Budget = { id: string; category_id: string; monthly_limit: number; rollover: boolean; starts_on: string };
/** The part of a transaction, or of a month's sum, that totals are made of. */
export type Flow = Pick<Transaction, "transaction_type" | "category_id" | "amount">;
type AccountFlow = { delta: number; income: number; expense: number; count: number; inflows: number };
export type TagSum = { tag: string; count: number; income: number; expense: number };
/** Accounts, categories and sums. Single transactions are only loaded where a page shows them. */
export type Book = {
  accounts: Account[]; categories: Category[]; calendar: Calendar;
  /** One entry per type and category in each month that has any. */
  months: Map<string, (Flow & { count: number })[]>;
  /** How much each month moved the money in the active accounts. */
  cash: Map<string, number>;
  flows: Map<string, AccountFlow>; /** What was recorded without an account. */ unassigned: number; tags: TagSum[]; count: number;
  /** The database knows subcategories and divided purchases. */ extended: boolean;
};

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

const COLUMNS = "id,transaction_type,amount,occurred_on,note,tags,account_id,to_account_id,category_id";
/** An older database does not have the last two. */
const columns = async () => (await start())?.cheques ? `${COLUMNS},recurring_id,split_id` : COLUMNS;
export type Summary = { accounts: (AccountFlow & { id: string | null })[]; months: (Flow & { date: string; count: number })[]; cash: { date: string; delta: number }[]; tags: TagSum[] };

/** What finely_summary() returns, worked out here for a database that does not have that function yet. */
export function summarize(rows: Transaction[], accounts: Pick<Account, "id" | "archived_at">[]): Summary {
  const archived = new Set(accounts.filter((item) => item.archived_at).map((item) => item.id)); const flows = new Map<string | null, AccountFlow>(); const cash: Summary["cash"] = []; const tags = new Map<string, TagSum>();
  const move = (id: string | null, delta: number, row: Transaction, incoming: boolean) => {
    const flow = flows.get(id) ?? { delta: 0, income: 0, expense: 0, count: 0, inflows: 0 }; flow.delta += delta; flow.count++; if (incoming) flow.inflows++;
    if (row.transaction_type !== "transfer") flow[row.transaction_type] += Number(row.amount);
    flows.set(id, flow); if (!archived.has(id ?? "")) cash.push({ date: row.occurred_on, delta });
  };
  for (const row of rows) {
    const amount = Number(row.amount); const income = row.transaction_type === "income"; move(row.account_id, income ? amount : -amount, row, income);
    if (row.transaction_type === "transfer") move(row.to_account_id, amount, row, true);
    for (const tag of row.tags) { const sum = tags.get(tag) ?? { tag, count: 0, income: 0, expense: 0 }; sum.count++; if (row.transaction_type !== "transfer") sum[row.transaction_type] += amount; tags.set(tag, sum); }
  }
  return { accounts: [...flows].map(([id, flow]) => ({ id, ...flow })), months: rows.map(({ transaction_type, category_id, amount, occurred_on }) => ({ transaction_type, category_id, amount, date: occurred_on, count: 1 })), cash, tags: [...tags.values()].sort((a, b) => b.count - a.count) };
}
export function openBook(summary: Summary, accounts: Account[], categories: Category[], calendar: Calendar, extended = false): Book {
  const known = new Set(accounts.map((item) => item.id)); const months: Book["months"] = new Map(); const cash: Book["cash"] = new Map(); const sums = new Map<string, Flow & { count: number }>();
  for (const { date, transaction_type, category_id, amount, count } of summary.months) {
    const month = monthKey(date, calendar); const key = `${month}/${transaction_type}/${category_id}`; const old = sums.get(key);
    if (old) { old.amount += Number(amount); old.count += count; continue; }
    const sum = { transaction_type, category_id, amount: Number(amount), count }; sums.set(key, sum); const list = months.get(month); if (list) list.push(sum); else months.set(month, [sum]);
  }
  for (const { date, delta } of summary.cash) { const month = monthKey(date, calendar); cash.set(month, (cash.get(month) ?? 0) + Number(delta)); }
  return {
    accounts, categories, calendar, extended, months, cash, tags: summary.tags, count: [...sums.values()].reduce((sum, item) => sum + item.count, 0),
    flows: new Map(summary.accounts.flatMap((flow) => flow.id && known.has(flow.id) ? [[flow.id, flow] as const] : [])), unassigned: summary.accounts.reduce((sum, flow) => flow.id && known.has(flow.id) ? sum : sum + Number(flow.delta), 0),
  };
}

/** One stable loader per calendar, because month sums belong to a calendar and useQuery() tells loaders apart by identity. */
export const perCalendar = <T,>(make: (calendar: Calendar) => Promise<T>): Record<Calendar, () => Promise<T>> => ({ jalali: () => make("jalali"), gregorian: () => make("gregorian") });

export async function readBook(calendar: Calendar): Promise<Book> {
  const shared = await start(calendar); if (shared) return openBook(shared.summary, shared.accounts, shared.categories, calendar, Boolean(shared.cheques));
  const db = createClient(); const exact = { count: "exact" } as const;
  // Archived accounts and categories are included: old transactions still need their names. `get` keeps this a read, so it is cached like one.
  const [summary, accounts, categories] = await Promise.all([
    db.rpc("finely_summary", { p_starts: monthStarts(calendar) }, { get: true }),
    fetchAll<Account>((from, to) => db.from("accounts").select("id,name,account_type,color,opening_balance,archived_at", exact).order("created_at").order("id").range(from, to)),
    fetchAll<Category>((from, to) => db.from("categories").select("id,name,category_type,color,icon,sort_order,archived_at", exact).order("sort_order").order("name").order("id").range(from, to)),
  ]);
  return openBook(isMissing(summary.error) ? summarize(await loadTransactions(), accounts) : must(summary) as Summary, accounts, categories, calendar);
}
export const loadBook = perCalendar(readBook);

const NEWEST = [["occurred_on", false], ["created_at", false], ["id", true]] as const;
const list = (fields: string, count?: "exact") => createClient().from("transactions").select(fields, { count });
const ordered = (query: ReturnType<typeof list>) => NEWEST.reduce((old, [column, ascending]) => old.order(column, { ascending }), query as never as { order(column: string, options: { ascending: boolean }): typeof query }) as typeof query;

export type Filters = { search: string; type: "all" | TransactionType; account: string; category: string; tag: string; from: string; to: string };
export const NO_FILTERS: Filters = { search: "", type: "all", account: "all", category: "all", tag: "all", from: "", to: "" };
const quoted = (text: string) => `"${text.replace(/[\\"]/g, "\\$&")}"`;
/** What the search box means: the note, or anything whose name contains the text. */
function searchOf(search: string, book: Pick<Book, "accounts" | "categories" | "tags">) {
  const text = search.trim(); if (!text) return null; const small = text.toLocaleLowerCase("fa"); const has = (name: string) => name.toLocaleLowerCase("fa").includes(small);
  // PostgREST also reads * as a wildcard, so it stands for any one letter here.
  return { pattern: `%${text.replace(/[\\%_]/g, "\\$&").replaceAll("*", "_")}%`, categories: book.categories.filter((item) => has(item.name)).flatMap((item) => familyOf(item.id, book.categories)).slice(0, 100), accounts: book.accounts.filter((item) => has(item.name)).map((item) => item.id).slice(0, 100), tags: book.tags.filter((item) => has(item.tag)).map((item) => item.tag).slice(0, 50) };
}
function narrow(query: ReturnType<typeof list>, filters: Filters, book: Pick<Book, "accounts" | "categories" | "tags">) {
  const { type, account, category, tag, from, to } = filters; const search = searchOf(filters.search, book); let next = query;
  if (type !== "all") next = next.eq("transaction_type", type);
  if (account !== "all") next = next.or(`account_id.eq.${account},to_account_id.eq.${account}`);
  if (category !== "all") next = next.in("category_id", familyOf(category, book.categories));
  if (tag !== "all") next = next.contains("tags", `{${quoted(tag)}}`);
  if (from) next = next.gte("occurred_on", from);
  if (to) next = next.lte("occurred_on", to);
  if (search) next = next.or([`note.ilike.${quoted(search.pattern)}`, search.categories.length && `category_id.in.(${search.categories})`, search.accounts.length && `account_id.in.(${search.accounts})`, search.tags.length && `tags.ov.${quoted(`{${search.tags.map(quoted)}}`)}`].filter(Boolean).join());
  return next;
}
const NOTHING = { accounts: [], categories: [], tags: [] };
/** Every matching transaction, newest first. For a stretch of time or a file, never for a page that only needs sums. */
export async function loadTransactions(filters: Partial<Filters> = {}, book: Pick<Book, "accounts" | "categories" | "tags"> = NOTHING): Promise<Transaction[]> {
  // The last two months are already here with everything else.
  if (filters.from && Object.entries(filters).every(([name, value]) => name === "from" || name === "to" || value === NO_FILTERS[name as keyof Filters])) { const shared = await start(); if (shared?.rows && filters.from >= shared.from) return shared.rows.filter((row) => row.occurred_on >= filters.from! && (!filters.to || row.occurred_on <= filters.to)); }
  const fields = await columns(); return fetchAll<Transaction>((from, to) => ordered(narrow(list(fields, "exact"), { ...NO_FILTERS, ...filters }, book)).range(from, to));
}
export const loadRecent = () => fromStart((shared) => shared.latest, () => loadLatest(7));
export const loadLatest = async (limit: number, filters: Partial<Filters> = {}) => (must(await ordered(narrow(list(await columns()), { ...NO_FILTERS, ...filters }, NOTHING)).limit(limit)) ?? []) as unknown as Transaction[];

/** Earlier transactions of one type whose note shares the text or a word with this one, for guessing the category. */
export async function loadSimilar(note: string, type: TransactionType) {
  const words = [note, ...note.split(/\s+/).filter((word) => word.length > 1).slice(0, 6)].map((text) => `note.ilike.${quoted(`%${text.replace(/[\\%_]/g, "\\$&").replaceAll("*", "_")}%`)}`);
  return must(await createClient().from("transactions").select("transaction_type,category_id,note").eq("transaction_type", type).not("category_id", "is", null).neq("note", "").or([...new Set(words)].join()).order("occurred_on", { ascending: false }).limit(300)) as Pick<Transaction, "transaction_type" | "category_id" | "note">[];
}

const loaders = new Map<string, () => Promise<unknown>>();
/** One stable loader per key, so useQuery() finds its last answer again. The key has to name everything the loader depends on. */
export function loaderFor<T>(key: string, load: () => Promise<T>) { if (!loaders.has(key)) loaders.set(key, load); return loaders.get(key) as () => Promise<T>; }
export const loadMonth = (month: string, calendar: Calendar) => loaderFor(`month/${calendar}/${month}`, () => loadTransactions({ from: monthStart(month, calendar), to: monthEnd(month, calendar) }));

export const PAGE = 50;
/** The first pages of a filtered list with its count and sums. Pages already seen come from the request cache. */
export async function findTransactions(filters: Filters, pages: number, book: Book) {
  try { return withWaiting(await askTransactions(filters, pages, book), filters, book); }
  catch (error) {
    // While the server is overloaded, the last two months are searched right here.
    const shared = isBusy(error) ? await start() : null; if (!shared?.rows) throw error;
    const found = shared.rows.filter((row) => matches(row, filters, book)); return { rows: found.slice(0, pages * PAGE), count: found.length, ...totals(found) };
  }
}
/** What still waits on this device is part of the list too. */
function withWaiting(found: { rows: Transaction[]; count: number; income: number; expense: number }, filters: Filters, book: Book) {
  const seen = new Set(found.rows.map((row) => row.id)); const extra = readOutbox().flatMap((item) => item.rows).filter((row) => !seen.has(row.id) && matches(row, filters, book)); if (!extra.length) return found; const sums = totals(extra);
  return { rows: [...extra, ...found.rows].sort((a, b) => b.occurred_on.localeCompare(a.occurred_on)), count: found.count + extra.length, income: Number(found.income) + sums.income, expense: Number(found.expense) + sums.expense };
}
/** All parts of a divided purchase, the biggest first. */
export const loadSplit = async (split: string) => readOutbox().find((item) => item.rows[0].split_id === split)?.rows.toSorted((a, b) => b.amount - a.amount) ?? (must(await list(await columns(), "exact").eq("split_id", split).order("amount", { ascending: false }).order("id")) ?? []) as unknown as Transaction[];

/** The same conditions as narrow(), for rows that are already here. */
export function matches(row: Transaction, { type, account, category, tag, from, to, search }: Filters, book: Pick<Book, "accounts" | "categories" | "tags">) {
  const text = search.trim().toLocaleLowerCase("fa"); const has = (value?: string) => Boolean(value?.toLocaleLowerCase("fa").includes(text));
  return (type === "all" || row.transaction_type === type) && (account === "all" || row.account_id === account || row.to_account_id === account) && (category === "all" || familyOf(category, book.categories).includes(row.category_id ?? "")) && (tag === "all" || row.tags.includes(tag)) && (!from || row.occurred_on >= from) && (!to || row.occurred_on <= to)
    && (!text || has(row.note) || row.tags.some(has) || searchOf(search, { ...book, tags: [] })!.categories.includes(row.category_id ?? "") || has(book.accounts.find((item) => item.id === row.account_id)?.name));
}
async function askTransactions(filters: Filters, pages: number, book: Book) {
  const db = createClient(); const fields = await columns(); const search = searchOf(filters.search, book); const pick = (value: string) => value === "all" || !value ? undefined : value;
  const [first, sums, ...others] = await Promise.all([
    ordered(narrow(list(fields, "exact"), filters, book)).range(0, PAGE - 1),
    db.rpc("finely_filtered_totals", { p_type: pick(filters.type), p_account: pick(filters.account), p_category: pick(filters.category), p_tag: pick(filters.tag), p_from: pick(filters.from), p_to: pick(filters.to), p_term: search?.pattern, p_term_categories: search?.categories, p_term_accounts: search?.accounts, p_term_tags: search ? `{${search.tags.map(quoted)}}` : undefined }, { get: true }),
    ...Array.from({ length: pages - 1 }, (_, index) => ordered(narrow(list(fields), filters, book)).range((index + 1) * PAGE, (index + 2) * PAGE - 1)),
  ]);
  const rows = [must(first), ...others.map((result) => must(result))].flat() as unknown as Transaction[]; const count = first.count ?? rows.length;
  // The last day is completed, so a day's total always covers every row listed under it.
  const last = rows.at(-1)?.occurred_on; if (last && rows.length < count) { const seen = new Set(rows.map((row) => row.id)); rows.push(...(await loadTransactions({ ...filters, from: last, to: last }, book)).filter((row) => !seen.has(row.id))); }
  const missing = isMissing(sums.error); const { income, expense } = missing ? totals(await loadTransactions(filters, book)) : (must(sums) as { income: number; expense: number }[])[0];
  return { rows, count, income, expense };
}
export const loadBudgets = () => fromStart((shared) => shared.budgets, () => {
  const db = createClient();
  return fetchAll<Budget>((from, to) => db.from("budgets").select("id,category_id,monthly_limit,rollover,starts_on", { count: "exact" }).order("created_at").order("id").range(from, to));
});

export const active = <T extends { archived_at: string | null }>(items: T[]) => items.filter((item) => !item.archived_at);
export const byId = <T extends { id: string }>(items: T[]) => new Map(items.map((item) => [item.id, item]));
/** White is the database default for "no colour chosen" and would vanish on a card. */
export const swatch = (color?: string | null) => !color || color.toLowerCase() === "#ffffff" ? "#8a93a3" : color;

export function totals(rows: Pick<Transaction, "transaction_type" | "amount">[]) {
  let income = 0; let expense = 0;
  for (const row of rows) { if (row.transaction_type === "income") income += Number(row.amount); else if (row.transaction_type === "expense") expense += Number(row.amount); }
  return { income, expense, net: income - expense };
}

export function balances({ accounts, flows, unassigned }: Pick<Book, "accounts" | "flows" | "unassigned">) {
  const byAccount = new Map(accounts.map((account) => [account.id, Number(account.opening_balance) + Number(flows.get(account.id)?.delta ?? 0)]));
  return { byAccount, total: active(accounts).reduce((sum, account) => sum + byAccount.get(account.id)!, unassigned) };
}

/** A category and everything filed under it. */
export const familyOf = (id: string, categories: Category[]) => [id, ...categories.filter((item) => item.parent_id === id).map((item) => item.id)];
/** Main categories in their own order, each followed by its subcategories. One whose parent is not in the list stands by itself. */
export function treeOf(categories: Category[]) {
  const ids = new Set(categories.map((item) => item.id)); const children = new Map<string, Category[]>(); const mains: Category[] = [];
  for (const item of categories) if (item.parent_id && ids.has(item.parent_id)) children.set(item.parent_id, [...children.get(item.parent_id) ?? [], item]); else mains.push(item);
  return mains.map((item) => ({ item, children: children.get(item.id) ?? [] }));
}
/** The choices of a category list. A subcategory carries the name of its parent, so it is clear on its own. */
export const categoryOptions = (categories: Category[]) => treeOf(categories).flatMap(({ item, children }) => [{ value: item.id, label: item.name }, ...children.map((child) => ({ value: child.id, label: `${item.name} › ${child.name}` }))]);

/** One entry per main category; what belongs to a subcategory counts there, and is listed in `parts` as well. */
export function sumByCategory(rows: Flow[], type: "income" | "expense", categories: Category[]) {
  const names = byId(categories); const sums = new Map<string, { amount: number; parts: Map<string, number> }>();
  for (const row of rows) if (row.transaction_type === type) {
    const own = row.category_id ?? ""; const main = names.get(own)?.parent_id ?? own; const sum = sums.get(main) ?? { amount: 0, parts: new Map() };
    sum.amount += Number(row.amount); sum.parts.set(own, (sum.parts.get(own) ?? 0) + Number(row.amount)); sums.set(main, sum);
  }
  const all = [...sums.values()].reduce((sum, item) => sum + item.amount, 0);
  return [...sums].map(([id, { amount, parts }]) => ({
    id, amount, name: names.get(id)?.name ?? NO_CATEGORY, icon: categoryIcon(names.get(id)), color: swatch(names.get(id)?.color), share: amount / all * 100,
    parts: parts.size > 1 || !parts.has(id) ? [...parts].map(([part, sum]) => ({ id: part, amount: sum, name: part === id ? "بدون زیردسته" : names.get(part)?.name ?? NO_CATEGORY })).sort((a, b) => b.amount - a.amount) : [],
  })).sort((a, b) => b.amount - a.amount);
}
/** What was spent on each category by itself, main ones including their subcategories. */
export function spentOn(rows: Flow[], categories: Category[]) {
  const names = byId(categories); const sums = new Map<string, number>();
  for (const row of rows) if (row.transaction_type === "expense" && row.category_id) for (const id of [row.category_id, names.get(row.category_id)?.parent_id]) if (id) sums.set(id, (sums.get(id) ?? 0) + Number(row.amount));
  return sums;
}

export async function currentUserId() {
  // Read from this browser. The database checks the token itself on every request, so asking the server first would add nothing.
  const { data: { session }, error } = await createClient().auth.getSession(); if (error) throw error;
  if (!session) throw new UserError("نشستت منقضی شده است. دوباره وارد شو.");
  return session.user.id;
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
