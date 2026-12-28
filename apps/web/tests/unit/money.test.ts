import { expect, setSystemTime, test } from "bun:test";
import { completeLayout, DEFAULT_LAYOUT, moveCard, toggleCard } from "@/lib/dashboard";
import { monthKey } from "@/lib/dates";
import { balances, openBook, summarize, type Account, type Category, type Transaction } from "@/lib/finance";
import { expected, runway, usualDay } from "@/lib/forecast";
import { budgetStates, categoryFromHistory } from "@/lib/insights";
import { holding, type Investment } from "@/lib/investments";
import { netWorthHistory } from "@/lib/networth";
import { netOf, openDues, type Entry, type Person } from "@/lib/people";
import type { Installment } from "@/lib/plans";
import { reminderFor } from "@/lib/push-messages";
import { dueDates, nextAfter, type Recurring } from "@/lib/recurring";
import { settlements } from "@/lib/spaces";

setSystemTime(new Date("2026-12-26T09:00:00"));
const now = "2026-12-26"; let id = 0;
const account = (name: string, opening_balance = 0, archived_at: string | null = null): Account => ({ id: name, name, account_type: "bank", color: "#257de0", opening_balance, archived_at });
const row = (transaction_type: Transaction["transaction_type"], amount: number, occurred_on: string, more: Partial<Transaction> = {}): Transaction => ({ id: String(++id), transaction_type, amount, occurred_on, note: "", tags: [], account_id: "a", to_account_id: null, category_id: null, ...more });
const food: Category = { id: "food", name: "خوراک", category_type: "expense", color: "#f47230", icon: null, sort_order: 0, archived_at: null };
const bookOf = (rows: Transaction[], accounts: Account[], categories: Category[] = []) => openBook(summarize(rows, accounts), accounts, categories, "jalali");
const entry = (direction: Entry["direction"], amount: number, occurred_on: string, due_on: string | null = null): Entry => ({ id: String(++id), direction, amount, occurred_on, due_on, account_id: null, note: "", created_at: occurred_on });
const person = (...person_entries: Entry[]): Person => ({ id: "p", name: "سارا", note: "", color: "#257de0", person_entries });
const loan = (start_on: string, paid: number[] = []): Installment => ({ id: "loan", name: "خودرو", creditor: null, monthly_amount: 100, total_installments: 3, start_on, color: "#257de0", note: "", installment_payments: paid.map((installment_number) => ({ installment_number, paid_on: "2026-12-01" })) });
const rule = (more: Partial<Recurring> = {}): Recurring => ({ id: "rule", transaction_type: "expense", amount: 50, account_id: "a", to_account_id: null, category_id: null, note: "اجاره", tags: [], frequency: "monthly", calendar_type: "jalali", start_on: "2026-11-26", next_on: "2026-12-26", end_on: null, auto: true, paused: false, ...more });

test("balances follow transfers, leave archived accounts out and keep money without an account", () => {
  const book = bookOf([row("income", 10, now), row("expense", 3, now, { account_id: "b" }), row("transfer", 40, now, { to_account_id: "b" }), row("expense", 5, now, { account_id: null })], [account("a", 100), account("b", -50), account("z", 999, now)]);
  const { byAccount, total } = balances(book); expect(byAccount.get("a")).toBe(70); expect(byAccount.get("b")).toBe(-13); expect(total).toBe(52);
});

test("a rollover budget gets what was left last month", () => {
  const book = bookOf([row("expense", 30, "2026-12-10", { category_id: "food" }), row("expense", 60, now, { category_id: "food" })], [account("a")], [food]);
  const [state] = budgetStates(book, [{ id: "b", category_id: "food", monthly_limit: 100, rollover: true, starts_on: "2020-01-01" }], monthKey(now, "jalali")); expect(state).toMatchObject({ limit: 170, carried: 70, spent: 60 });
});

test("a category is only suggested after two matches", () => {
  const past = [row("expense", 1, now, { note: "ناهار", category_id: "food" })]; expect(categoryFromHistory("ناهار", "expense", past)).toBeNull();
  expect(categoryFromHistory("ناهار با علی", "expense", [...past, row("expense", 1, now, { note: "ناهار شرکت", category_id: "food" }), row("expense", 1, now, { note: "ناهار", category_id: "food" })])).toBe("food");
});

test("selling keeps the average cost and never goes below zero", () => {
  const trade = (transaction_type: "buy" | "sell", quantity: number, amount_paid: number, occurred_on: string) => ({ id: occurred_on, transaction_type, quantity, amount_paid, occurred_on, note: "", created_at: occurred_on });
  expect(holding([trade("buy", 2, 200, "2026-01-01"), trade("buy", 2, 400, "2026-01-02"), trade("sell", 1, 500, "2026-01-03")] as Investment["investment_transactions"])).toEqual({ quantity: 3, cost: 450, valid: true });
  expect(holding([trade("sell", 1, 1, "2026-01-01"), trade("buy", 2, 2, "2026-01-02")] as Investment["investment_transactions"]).valid).toBe(false);
});

test("a monthly rule on the 31st comes back to the 31st after a short month", () => {
  const monthly = { frequency: "monthly" as const, calendar_type: "gregorian" as const, start_on: "2026-01-31" };
  expect(["2026-01-31", "2026-02-28", "2026-03-31"].map((date) => nextAfter(monthly, date))).toEqual(["2026-02-28", "2026-03-31", "2026-04-30"]);
  expect(dueDates({ ...monthly, next_on: "2026-10-31", end_on: "2026-11-30", paused: false })).toEqual(["2026-10-31", "2026-11-30"]);
});

test("paying back in pieces closes the oldest debt first", () => {
  const sara = person(entry("gave", 100, "2026-10-01", "2026-12-01"), entry("gave", 50, "2026-11-01", "2027-01-10"), entry("got", 120, "2026-12-05")); expect(netOf(sara)).toBe(30);
  expect(openDues(sara).map(({ due, amount }) => [due, amount])).toEqual([["2027-01-10", 30]]);
  expect(openDues(person(entry("got", 80, "2026-12-01", "2026-12-20"), entry("gave", 30, "2026-12-10"))).map(({ amount }) => amount)).toEqual([-50]);
  expect(openDues(person(entry("gave", 5, now, now), entry("got", 5, now)))).toEqual([]);
});

test("the forecast counts overdue items today and finds the lowest day", () => {
  const events = expected({ rules: [rule(), rule({ id: "pay", transaction_type: "income", amount: 500, next_on: "2027-01-05" }), rule({ id: "off", paused: true })], installments: [loan("2026-12-20")], people: [person(entry("gave", 70, "2026-12-01", "2026-12-30"))], cheques: [] }, "2027-01-20", now);
  expect(events.map((event) => [event.date, event.amount, event.late])).toEqual([["2026-12-26", -100, true], ["2026-12-26", -50, false], ["2026-12-30", 70, false], ["2027-01-05", 500, false], ["2027-01-19", -100, false]]);
  const { days, end, low } = runway(120, events, "2027-01-20", now); expect(days).toHaveLength(26); expect(end).toBe(440); expect(low).toEqual({ date: "2026-12-26", balance: -30 });
});

test("one big purchase is not an ordinary day", () => {
  const rows = Array.from({ length: 20 }, (_, index) => row("expense", 10, `2026-12-${String(index + 1).padStart(2, "0")}`)); expect(usualDay([...rows, row("expense", 9_000, "2026-12-03")], now)).toBe(10); expect(usualDay(rows.slice(0, 5), now)).toBe(0);
});

test("net worth walks back month by month and ends at today's total", () => {
  const book = bookOf([row("income", 1_000, "2026-10-28"), row("expense", 300, "2026-11-25"), row("expense", 100, now)], [account("a", 50)]);
  const points = netWorthHistory(book, { goals: [], investments: [], installments: [loan("2026-12-20")], people: [person(entry("gave", 40, "2026-12-24"))] }, {});
  // 21 Dec is the last day of Azar. The loan starts a month before its first instalment, on 20 Nov.
  expect(points.map((point) => [point.key, point.total])).toEqual([["1405-08", 1_050 - 300], ["1405-09", 750 - 300], ["1405-10", 650 + 40 - 300]]);
});

test("settling up brings everyone to zero in few payments", () => {
  for (const nets of [[90, -30, -60], [100, -100, 0], [70, 30, -50, -50], [1, 1, 1, -3]]) {
    const members = nets.map((net, index) => ({ id: String(index), net })); const payments = settlements(members); const left = new Map(members.map((member) => [member.id, member.net]));
    for (const { from, to, amount } of payments) { expect(amount).toBeGreaterThan(0); left.set(from, left.get(from)! + amount); left.set(to, left.get(to)! - amount); }
    expect([...left.values()].every((net) => net === 0)).toBe(true); expect(payments.length).toBeLessThan(nets.length);
  }
});

test("the push message names what is close and stays quiet otherwise", () => {
  const price = (amount: number) => `${amount}`; const quiet = { installments: [loan("2027-02-20")], people: [], cheques: [], waiting: [] }; expect(reminderFor(quiet, 3, now, price)).toBeNull();
  const message = reminderFor({ installments: [loan("2026-12-27")], people: [person(entry("got", 9, "2026-12-01", "2026-12-20"))], cheques: [], waiting: [{ note: "قبض برق", amount: 7 }] }, 3, now, price)!;
  expect(message.url).toBe("/app/people"); expect(message.body.split("\n")).toHaveLength(3); expect(message.body).toContain("خودرو»: فردا"); expect(message.body).toContain("۶ روز عقب‌افتاده");
});

test("the layout keeps every card exactly once", () => {
  const all = (layout: typeof DEFAULT_LAYOUT) => [...layout.main, ...layout.side, ...layout.hidden].sort(); const wanted = all(DEFAULT_LAYOUT);
  for (const saved of [null, "x", [], { main: ["trend", "trend", "gone", 5], hidden: ["accounts"] }]) expect(all(completeLayout(saved))).toEqual(wanted);
  expect(completeLayout({ main: ["trend"], side: [], hidden: ["accounts"] }).hidden).toContain("accounts");
  let layout = DEFAULT_LAYOUT; const last = layout.main.at(-1)!; layout = moveCard(layout, last, 1); expect(layout.side[0]).toBe(last); expect(moveCard(layout, last, -1)).toEqual(DEFAULT_LAYOUT); expect(moveCard(DEFAULT_LAYOUT, DEFAULT_LAYOUT.main[0], -1)).toEqual(DEFAULT_LAYOUT);
  const hidden = toggleCard(DEFAULT_LAYOUT, "trend"); expect(hidden.hidden).toContain("trend"); expect(all(toggleCard(hidden, "trend"))).toEqual(wanted);
});
