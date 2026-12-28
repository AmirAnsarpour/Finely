import { type Book, type Budget, type Category, type Transaction, balances, spentOn } from "@/lib/finance";
import { dateParts, daysInMonth, monthKey, shiftMonth, today } from "@/lib/dates";

export type BudgetState = Budget & { category?: Category; spent: number; limit: number; carried: number; share: number; forecast: { total: number; overOn: number | null } | null };
/** A budget with rollover also gets what the previous month left unspent, provided the budget already existed then. */
export function budgetStates({ categories, months, calendar }: Book, budgets: Budget[], month: string): BudgetState[] {
  const now = today(); const previous = shiftMonth(month, -1);
  const spentIn = (key: string) => spentOn(months.get(key) ?? [], categories);
  const spent = spentIn(month); const before = spentIn(previous); const length = daysInMonth(month, calendar); const day = monthKey(now, calendar) === month ? dateParts(now, calendar).d : null;
  return budgets.map((budget) => {
    const own = Number(budget.monthly_limit); const used = spent.get(budget.category_id) ?? 0;
    const carried = budget.rollover && monthKey(budget.starts_on, calendar) <= previous ? Math.max(0, own - (before.get(budget.category_id) ?? 0)) : 0;
    const limit = own + carried;
    // Two days say nothing about a month, so the pace is only extended from day three.
    const total = day && day >= 3 && day < length && used ? used / day * length : 0; const overOn = total > limit && used < limit ? Math.max(day! + 1, Math.ceil(limit / (used / day!))) : null;
    return { ...budget, category: categories.find((item) => item.id === budget.category_id), spent: used, limit, carried, share: used / limit * 100, forecast: total ? { total, overOn } : null };
  }).sort((a, b) => b.share - a.share);
}

/** Budgets added up. One on a subcategory is already part of the one on its main category, if there is one. */
export function budgetTotals(states: BudgetState[]) {
  const covered = new Set(states.map((item) => item.category_id)); const own = states.filter((item) => !covered.has(item.category?.parent_id ?? ""));
  return { limit: own.reduce((sum, item) => sum + item.limit, 0), spent: own.reduce((sum, item) => sum + item.spent, 0) };
}

/** Suggests the category that notes like this one were filed under before. Needs at least two earlier matches. */
export function categoryFromHistory(note: string, type: string, rows: Pick<Transaction, "transaction_type" | "category_id" | "note">[]) {
  const text = note.trim().toLocaleLowerCase("fa"); if (text.length < 2) return null;
  const counts = new Map<string, number>();
  for (const row of rows) {
    const other = row.note.trim().toLocaleLowerCase("fa");
    if (row.transaction_type !== type || !row.category_id || other.length < 2 || !(other.includes(text) || text.includes(other))) continue;
    counts.set(row.category_id, (counts.get(row.category_id) ?? 0) + 1);
  }
  const [best] = [...counts].sort((a, b) => b[1] - a[1]);
  return best && best[1] >= 2 ? best[0] : null;
}

/**
 * What the account would hold after this transaction, or null when a warning makes no sense: credit accounts may go
 * below zero, and an account that never had money recorded has no known balance.
 */
export function balanceAfter(book: Book, accountId: string, amount: number, editing?: Transaction) {
  const account = book.accounts.find((item) => item.id === accountId);
  if (!account || account.account_type === "credit" || Number(account.opening_balance) < 0) return null;
  // The transaction being edited is taken out first.
  const incoming = editing && (editing.transaction_type === "income" ? editing.account_id === accountId : editing.to_account_id === accountId); const own = !editing ? 0 : incoming ? Number(editing.amount) : editing.account_id === accountId ? -Number(editing.amount) : 0;
  if (Number(account.opening_balance) <= 0 && (book.flows.get(accountId)?.inflows ?? 0) - (incoming ? 1 : 0) <= 0) return null;
  const current = balances(book).byAccount.get(accountId)!; const available = current - own; const after = available - amount;
  // An edit that leaves an already negative account no worse is not the edit's fault.
  return after < 0 && !(editing && after >= current) ? { available } : null;
}

export const knownTags = (book: Book) => book.tags.map((item) => item.tag).sort((a, b) => a.localeCompare(b, "fa"));
