import { expect, test } from "bun:test";
import { categoryOptions, familyOf, openBook, spentOn, sumByCategory, summarize, type Budget, type Category, type Flow } from "@/lib/finance";
import { budgetStates, budgetTotals } from "@/lib/insights";
import { monthKey, today } from "@/lib/dates";

const category = (id: string, parent_id: string | null = null): Category => ({ id, name: id, category_type: "expense", color: "#000000", icon: null, sort_order: 0, archived_at: null, parent_id });
const all = [category("cafe", "food"), category("food"), category("car"), category("lost", "gone")]; const flow = (category_id: string | null, amount: number): Flow => ({ transaction_type: "expense", category_id, amount });
const flows = [flow("food", 10), flow("cafe", 30), flow("car", 5), flow(null, 5)];

test("a subcategory counts in its main category and stays visible", () => {
  const sums = sumByCategory(flows, "expense", all); expect(sums.map((item) => [item.id, item.amount, item.share])).toEqual([["food", 40, 80], ["car", 5, 10], ["", 5, 10]]);
  expect(sums[0].parts.map((part) => [part.id, part.amount])).toEqual([["cafe", 30], ["food", 10]]); expect(sums[1].parts).toEqual([]); expect(Object.fromEntries(spentOn(flows, all))).toEqual({ food: 40, cafe: 30, car: 5 });
});
test("lists show subcategories under their parent, and never lose one", () => { expect(categoryOptions(all).map((item) => item.label)).toEqual(["food", "food › cafe", "car", "lost"]); expect(familyOf("food", all)).toEqual(["food", "cafe"]); });
test("budgets of a main category and its subcategory are not added twice", () => {
  const rows = [{ id: "1", transaction_type: "expense" as const, amount: 30, occurred_on: today(), note: "", tags: [], account_id: null, to_account_id: null, category_id: "cafe" }]; const book = openBook(summarize(rows, []), [], all, "gregorian"); const budget = (category_id: string, monthly_limit: number): Budget => ({ id: category_id, category_id, monthly_limit, rollover: false, starts_on: "2020-01-01" });
  const states = budgetStates(book, [budget("food", 100), budget("cafe", 40)], monthKey(today(), "gregorian")); expect(states.map((item) => [item.category_id, item.spent])).toEqual([["cafe", 30], ["food", 30]]); expect(budgetTotals(states)).toEqual({ limit: 100, spent: 30 }); expect(budgetTotals(states.filter((item) => item.category_id === "cafe"))).toEqual({ limit: 40, spent: 30 });
});
