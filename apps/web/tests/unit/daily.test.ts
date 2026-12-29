import { expect, test } from "bun:test";
import type { Cheque } from "@/lib/cheques";
import { correction, daily, fromKept, ifBought } from "@/lib/daily";
import type { Plans } from "@/lib/forecast";
import { openBook, summarize, type Account, type Transaction } from "@/lib/finance";
import type { Recurring } from "@/lib/recurring";
import { keptNow } from "@/lib/settings";
import { readBalance, parseBankSms } from "@/lib/sms";

const account = (id: string, opening_balance: number, account_type = "bank"): Account => ({ id, name: id, account_type, color: "#000000", opening_balance, archived_at: null });
const spend = (amount: number, occurred_on: string, more: Partial<Transaction> = {}): Transaction => ({ id: crypto.randomUUID(), transaction_type: "expense", amount, occurred_on, note: "", tags: [], account_id: "bank", to_account_id: null, category_id: null, ...more });
const bookOf = (accounts: Account[], rows: Transaction[] = []) => openBook(summarize(rows, accounts), accounts, [], "gregorian");
const rule = (more: Partial<Recurring>): Recurring => ({ id: "r", transaction_type: "income", amount: 6000, account_id: "bank", to_account_id: null, category_id: null, note: "حقوق", tags: [], frequency: "monthly", calendar_type: "gregorian", start_on: "2026-12-11", next_on: "2026-12-11", end_on: null, auto: false, paused: false, ...more });
const plans = (more: Partial<Plans> = {}): Plans => ({ rules: [], installments: [], people: [], cheques: [], ...more }); const NOW = "2026-12-01";

test("money is spread up to the day before the salary", () => {
  const day = daily(bookOf([account("bank", 1000)]), plans({ rules: [rule({})] }), [], "gregorian", 0, NOW);
  expect(day.rate).toBe(100); expect(day.tight).toBe("2026-12-10"); expect(day.left).toBe(100); expect(day.payday?.date).toBe("2026-12-11");
});
test("bills are set aside, credit and savings do not count", () => {
  const rent = rule({ id: "rent", transaction_type: "expense", amount: 400, note: "اجاره", start_on: "2026-12-05", next_on: "2026-12-05" });
  const day = daily(bookOf([account("bank", 1100), account("card", 5000, "credit")]), plans({ rules: [rule({}), rent] }), [], "gregorian", 100, NOW); expect(day.rate).toBe(60); expect(day.bills).toBe(400);
});
test("what was spent today lowers today, not the share of the day", () => {
  const rows = [spend(30, NOW)]; const day = daily(bookOf([account("bank", 1000)], rows), plans({ rules: [rule({})] }), rows, "gregorian", 0, NOW); expect([day.rate, day.spent, day.left]).toEqual([100, 30, 70]);
});
test("rent, instalments and a catch-up are not today's shopping", () => {
  const rows = [spend(100, NOW, { recurring_id: "x" }), spend(100, NOW, { tags: ["قسط"] }), spend(100, NOW, { tags: ["ثبت‌نشده"] })]; expect(daily(bookOf([account("bank", 1000)], rows), plans(), rows, "gregorian", 0, NOW).spent).toBe(0);
});
test("a salary eaten by rent the next day does not look like plenty", () => {
  const rent = rule({ id: "rent", transaction_type: "expense", amount: 6000, start_on: "2026-12-12", next_on: "2026-12-12" }); const day = daily(bookOf([account("bank", 1000)]), plans({ rules: [rule({}), rent] }), [], "gregorian", 0, NOW); expect(day.rate).toBeLessThan(30);
});
test("a salary that is late, or money others owe, is not counted", () => {
  const late = rule({ start_on: "2026-11-25", next_on: "2026-11-25" }); const person = { id: "p", name: "علی", note: "", color: "", person_entries: [{ id: "e", direction: "gave" as const, amount: 9000, occurred_on: "2026-11-01", due_on: "2026-12-03", account_id: null, note: "", created_at: "" }] };
  const day = daily(bookOf([account("bank", 240)]), plans({ rules: [late], people: [person] }), [], "gregorian", 0, NOW); expect(day.tight).toBe("2026-12-24"); expect(day.rate).toBe(10);
});
test("buying: yes, not now but later, and never", () => {
  const day = daily(bookOf([account("bank", 1000)]), plans({ rules: [rule({})] }), [], "gregorian", 0, NOW);
  expect(ifBought(day, 100, NOW)).toMatchObject({ ok: true, after: 100, short: null, work: 0.5 });
  const later = ifBought(day, 1500, NOW); expect(later.ok).toBe(false); expect(later.short).toEqual({ date: NOW, amount: 500 }); expect(later.from).toBe("2026-12-11"); expect(ifBought(day, 99_000, NOW).from).toBeNull();
});
test("no money, no crash", () => { const day = daily(bookOf([]), plans(), [], "gregorian", 0, NOW); expect(day.left).toBe(0); expect(ifBought(day, 0, NOW).short).toBeNull(); });
test("a catch-up is one entry, or the start of an untouched account", () => {
  const rows = [spend(100, NOW)]; const book = bookOf([account("bank", 1000), account("cash", 0)], rows);
  expect(correction(book, "bank", 700, NOW)).toMatchObject({ gap: -200, row: { transaction_type: "expense", amount: 200 } }); expect(correction(book, "bank", 950, NOW)?.row).toMatchObject({ transaction_type: "income", amount: 50 }); expect(correction(book, "bank", 900, NOW)).toBeNull(); expect(correction(book, "cash", 500, NOW)).toEqual({ opening: 500, gap: 500 });
});
test("the balance in a bank message", () => {
  const message = "بانک ملت\nبرداشت: ۲,۵۰۰,۰۰۰-\nحساب ۱۲۳۴۵۶۷۸\nمانده: ۱۲,۳۴۰,۰۰۰\n۱۴۰۵/۰۹/۱۰"; expect(readBalance(message)).toEqual({ balance: 12_340_000, account: "5678" }); expect(parseBankSms(message, "2026-12-01")).toMatchObject({ amount: 2_500_000, balance: 12_340_000, type: "expense" });
  expect(readBalance("خرید ۵۰,۰۰۰ تومان کارت ۶۰۳۷*۱۲۳۴ موجودی ۲۰۰,۰۰۰ تومان")?.balance).toBe(2_000_000); expect(readBalance("سلام خوبی؟ فردا می‌آیی؟")).toBeNull();
});
test("a cheque the user wrote is set aside, one they were given only counts once it is cashed", () => {
  const cheque = (more: Partial<Cheque>): Cheque => ({ id: "c", direction: "paid", amount: 400, due_on: "2026-12-05", party: "علی", bank: "", number: "", account_id: null, category_id: null, note: "", status: "open", settled_on: null, ...more });
  const rate = (...cheques: Cheque[]) => daily(bookOf([account("bank", 1000)]), plans({ rules: [rule({})], cheques }), [], "gregorian", 0, NOW).rate;
  expect(rate()).toBe(100); expect(rate(cheque({}))).toBe(60); expect(rate(cheque({ direction: "received" }))).toBe(100); expect(rate(cheque({ status: "bounced" }))).toBe(60); expect(rate(cheque({ status: "cleared", settled_on: "2026-11-30" }))).toBe(100);
  // Cleared today: the balance fell, but nobody went shopping.
  const rows = [spend(400, NOW, { tags: ["چک"] })]; expect(daily(bookOf([account("bank", 1000)], rows), plans({ rules: [rule({})] }), rows, "gregorian", 0, NOW).spent).toBe(0);
});
test("money kept until a day is free on that day", () => {
  expect(keptNow({ amount: 5, until: "2026-12-02" }, NOW).amount).toBe(5); expect(keptNow({ amount: 5, until: NOW }, NOW)).toEqual({ amount: 0, until: null }); expect(keptNow({ amount: 5, until: null }, NOW).amount).toBe(5);
});
test("an expense says how much of the kept money it takes", () => {
  const book = bookOf([account("bank", 1000), account("card", 0, "credit")]); expect(fromKept(book, "bank", 600, 400)).toBe(0); expect(fromKept(book, "bank", 700, 400)).toBe(100); expect(fromKept(book, "card", 700, 400)).toBe(0); expect(fromKept(book, "bank", 700, 0)).toBe(0);
  // Changing a transaction counts only the difference.
  const old = spend(300, NOW); expect(fromKept(bookOf([account("bank", 1000)], [old]), "bank", 600, 400, old)).toBe(0);
});
