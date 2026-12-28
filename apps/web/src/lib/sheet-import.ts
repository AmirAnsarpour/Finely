import { must, UserError } from "@/lib/errors";
import { currentUserId, fetchAll, type Account, type Category } from "@/lib/finance";
import { stableId } from "@/lib/ids";
import { plainName, type Entry } from "@/lib/sheet";
import { createClient } from "@/lib/supabase/client";
import { inChunks } from "@/lib/undo";

const COLORS = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647", "#8a93a3"];
/** Names some apps write when there is no category. */
const EMPTY = new Set(["", "-", "بدون دسته", "بدون دسته بندی", "none", "uncategorized"]);
export type Imported = { added: number; known: number; undo: () => Promise<void> };

/**
 * Writes the entries of a file. Accounts and categories are found by name and made when missing. The id of a transaction
 * follows from what it says, so the same file, or a newer one that overlaps it, adds only what is new.
 */
export async function importEntries(entries: Entry[], rate: number, fallback: string, nested: boolean, onStep: (share: number) => void): Promise<Imported> {
  if (entries.length > 50_000) throw new UserError("بیش از ۵۰ هزار ردیف دارد. فایل را به چند بخش تقسیم کن.");
  const db = createClient(); const user_id = await currentUserId(); const exact = { count: "exact" } as const; const made = { accounts: [] as string[], categories: [] as string[] }; const added: string[] = [];
  const [accounts, categories] = await Promise.all([
    fetchAll<Pick<Account, "id" | "name" | "archived_at">>((from, to) => db.from("accounts").select("id,name,archived_at", exact).order("id").range(from, to)),
    fetchAll<Pick<Category, "id" | "name" | "category_type" | "archived_at" | "parent_id">>((from, to) => db.from("categories").select(nested ? "id,name,category_type,archived_at,parent_id" : "id,name,category_type,archived_at", exact).order("id").range(from, to)),
  ]);
  const undo = async () => {
    for (const chunk of inChunks(added)) must(await db.from("transactions").delete().in("id", chunk));
    // Subcategories go before the ones they belong to, because they were made after them.
    for (const chunk of inChunks(made.categories.reverse())) must(await db.from("categories").delete().in("id", chunk));
    for (const chunk of inChunks(made.accounts)) must(await db.from("accounts").delete().in("id", chunk));
  };

  // An active account wins over an archived one of the same name.
  const byName = new Map([...accounts].sort((a, b) => Number(!a.archived_at) - Number(!b.archived_at)).map((item) => [plainName(item.name), item.id])); const names = new Map(entries.flatMap((entry) => [entry.account, entry.to]).filter(Boolean).map((name) => [plainName(name), name])); const missing = [...names].filter(([key]) => !byName.has(key));
  if (missing.length > 50) throw new UserError("ستونی که برای «حساب» انتخاب شده بیش از ۵۰ نام تازه دارد. ستون درست را انتخاب کن، یا «ندارد» بگذار.");
  if (missing.length) {
    const rows = missing.map(([key, name], index) => { const id = crypto.randomUUID(); byName.set(key, id); return { id, user_id, name, account_type: /نقد|cash/i.test(name) ? "cash" : /کیف|wallet/i.test(name) ? "wallet" : "bank", color: COLORS[index % COLORS.length] }; });
    must(await db.from("accounts").insert(rows)); made.accounts.push(...rows.map((row) => row.id));
  }

  const known = new Map(categories.map((item) => [`${item.category_type}/${plainName(item.name)}`, item])); let order = categories.length;
  type Fresh = { id: string; user_id: string; name: string; category_type: "income" | "expense"; color: string; sort_order: number; parent_id?: string | null };
  const put = (level: Fresh[], type: "income" | "expense", name: string, parent?: string) => { const row: Fresh = { id: crypto.randomUUID(), user_id, name, category_type: type, color: COLORS[order % COLORS.length], sort_order: order++, ...(parent ? { parent_id: parent } : {}) }; level.push(row); known.set(`${type}/${plainName(name)}`, { ...row, archived_at: null }); return row.id; };
  const mains: Fresh[] = []; const subs: Fresh[] = []; const revive = new Set<string>(); const place = new Map<Entry, string | null>();
  const find = (type: string, name: string) => { const item = known.get(`${type}/${plainName(name)}`); if (item?.archived_at) revive.add(item.id); return item; };
  for (const entry of entries) {
    if (entry.type === "transfer") continue; const { type } = entry; const main = EMPTY.has(plainName(entry.category)) ? "" : entry.category; const sub = EMPTY.has(plainName(entry.sub)) || plainName(entry.sub) === plainName(main) ? "" : entry.sub; const name = main || sub; if (!name) { place.set(entry, null); continue; }
    const top = find(type, name); let id = top?.id ?? put(mains, type, name);
    if (main && sub && nested && !top?.parent_id) {
      // Names are unique, so «سایر» under a second parent gets that parent's name along.
      const own = find(type, sub); const other = own && own.parent_id !== id ? `${sub} (${main})`.slice(0, 80) : sub; id = (other === sub ? own : find(type, other))?.id ?? put(subs, type, other, id);
    }
    place.set(entry, id);
  }
  if (mains.length + subs.length > 200) throw new UserError("ستونی که برای «دسته» انتخاب شده بیش از ۲۰۰ نام تازه دارد. ستون درست را انتخاب کن، یا «ندارد» بگذار.");
  try {
    for (const level of [mains, subs]) for (const chunk of inChunks(level, 200)) { must(await db.from("categories").insert(chunk)); made.categories.push(...chunk.map((row) => row.id)); }
    if (revive.size) for (const chunk of inChunks([...revive])) must(await db.from("categories").update({ archived_at: null }).in("id", chunk));

    // Two equal rows of one file are two purchases, so each gets its own number.
    const twins = new Map<string, number>(); const rows: Record<string, unknown>[] = [];
    for (const entry of entries) {
      const account_id = byName.get(plainName(entry.account)) ?? fallback; const to_account_id = entry.type === "transfer" ? byName.get(plainName(entry.to))! : null; const amount = Math.round(entry.amount * rate); if (!Number.isSafeInteger(amount) || amount <= 0) continue;
      const print = [entry.date, entry.type, amount, plainName(entry.account), plainName(entry.to), plainName(entry.note)].join("/"); const twin = (twins.get(print) ?? 0) + 1; twins.set(print, twin);
      rows.push({ id: await stableId(`${user_id}/file/${print}/${twin}`), user_id, transaction_type: entry.type, amount, occurred_on: entry.date, account_id, to_account_id, category_id: place.get(entry) ?? null, note: entry.note, tags: entry.tags });
    }
    let done = 0;
    for (const chunk of inChunks(rows, 500)) { added.push(...(must(await db.from("transactions").upsert(chunk, { onConflict: "id", ignoreDuplicates: true }).select("id")) ?? []).map((row) => row.id as string)); done += chunk.length; onStep(done / rows.length); }
    return { added: added.length, known: rows.length - added.length, undo };
  } catch (error) { if (!added.length) await undo().catch(() => { /* what is left are empty names, which do no harm */ }); throw error; }
}
