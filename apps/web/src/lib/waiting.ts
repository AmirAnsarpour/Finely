import type { Summary, Transaction } from "@/lib/finance";
import type { Waiting } from "@/lib/outbox";

type Shared = { from: string; accounts: { id: string; archived_at: string | null }[]; summary: Summary; latest: Transaction[]; rows: Transaction[] | null };
const newest = (a: Transaction, b: Transaction) => b.occurred_on.localeCompare(a.occurred_on);
/** The answer of the server with what still waits on this device added, so today's number is right before anything is sent. */
export function addWaiting<T extends Shared>(shared: T, outbox: Waiting[]): T {
  if (!outbox.length) return shared;
  // Something that arrived but was not crossed off yet must not count twice.
  const here = new Set([...shared.rows ?? [], ...shared.latest].map((row) => row.id)); const rows = outbox.flatMap((item) => item.rows).filter((row) => !here.has(row.id)); if (!rows.length) return shared;
  const accounts = new Map(shared.summary.accounts.map((flow) => [flow.id, { ...flow }])); const months = [...shared.summary.months]; const cash = [...shared.summary.cash]; const tags = new Map(shared.summary.tags.map((tag) => [tag.tag, { ...tag }])); const archived = new Set(shared.accounts.filter((item) => item.archived_at).map((item) => item.id));
  const move = (id: string | null, delta: number, row: Transaction, incoming: boolean) => {
    const flow = accounts.get(id) ?? { id, delta: 0, income: 0, expense: 0, count: 0, inflows: 0 }; flow.delta = Number(flow.delta) + delta; flow.count = Number(flow.count) + 1; if (incoming) flow.inflows = Number(flow.inflows) + 1;
    if (row.transaction_type !== "transfer") flow[row.transaction_type] = Number(flow[row.transaction_type]) + row.amount; accounts.set(id, flow); if (!archived.has(id ?? "")) cash.push({ date: row.occurred_on, delta });
  };
  for (const row of rows) {
    const income = row.transaction_type === "income"; move(row.account_id, income ? row.amount : -row.amount, row, income); if (row.transaction_type === "transfer") move(row.to_account_id, row.amount, row, true);
    months.push({ transaction_type: row.transaction_type, category_id: row.category_id, amount: row.amount, date: row.occurred_on, count: 1 });
    for (const tag of row.tags) { const sum = tags.get(tag) ?? { tag, count: 0, income: 0, expense: 0 }; sum.count = Number(sum.count) + 1; if (row.transaction_type !== "transfer") sum[row.transaction_type] = Number(sum[row.transaction_type]) + row.amount; tags.set(tag, sum); }
  }
  // Stable sort: what waits comes first within its day.
  return { ...shared, summary: { accounts: [...accounts.values()], months, cash, tags: [...tags.values()] }, latest: [...rows, ...shared.latest].sort(newest).slice(0, Math.max(7, shared.latest.length)), rows: shared.rows && [...rows.filter((row) => row.occurred_on >= shared.from), ...shared.rows].sort(newest) };
}
