import { expect, test } from "bun:test";
import { openBook, summarize, type Account, type Transaction } from "../../src/lib/finance";
import type { Waiting } from "../../src/lib/outbox";
import { addWaiting } from "../../src/lib/waiting";

const row = (id: string, change: Partial<Transaction> = {}) => ({ id, transaction_type: "expense", amount: 1000, occurred_on: "2026-12-20", note: "", tags: [], account_id: "a", to_account_id: null, category_id: "c", ...change }) as Transaction;
const wait = (...rows: Transaction[]): Waiting => ({ id: rows[0].id, at: 1, rows: rows.map((item) => ({ ...item, user_id: "u" })) });
const accounts = [{ id: "a", name: "A", account_type: "bank", color: "", opening_balance: 0, archived_at: null }, { id: "b", name: "B", account_type: "bank", color: "", opening_balance: 0, archived_at: null }] as Account[];
const shared = (rows: Transaction[]) => ({ from: "2026-11-21", accounts, summary: summarize(rows, accounts), latest: rows.slice(0, 7), rows });

test("what waits counts as if the server had it", () => {
  const old = [row("1"), row("2", { transaction_type: "income", amount: 9000, tags: ["x"] })]; const fresh = [row("3", { amount: 400, tags: ["x"] }), row("4", { transaction_type: "transfer", to_account_id: "b", category_id: null, amount: 700 })];
  const book = (summary: ReturnType<typeof summarize>) => { const { flows, months, cash, tags, count } = openBook(summary, accounts, [], "jalali"); return { flows, months, cash, tags, count }; };
  expect(book(addWaiting(shared(old), [wait(fresh[0]), wait(fresh[1])]).summary)).toEqual(book(summarize([...old, ...fresh], accounts)));
});
test("something that already arrived is not counted twice", () => { const value = shared([row("1")]); expect(addWaiting(value, [wait(row("1"))])).toBe(value); });
test("the answer that is kept is not changed", () => { const value = shared([row("1")]); const before = structuredClone(value); addWaiting(value, [wait(row("2", { tags: ["x"] }))]); expect(value).toEqual(before); });
test("newest first, and what waits first within its day", () => {
  const value = addWaiting(shared([row("1"), row("2", { occurred_on: "2026-12-10" })]), [wait(row("3")), wait(row("4", { occurred_on: "2026-12-15" })), wait(row("5", { occurred_on: "2026-01-01" }))]);
  expect(value.latest.map((item) => item.id)).toEqual(["3", "1", "4", "2", "5"]); expect(value.rows!.map((item) => item.id)).toEqual(["3", "1", "4", "2"]);
});
