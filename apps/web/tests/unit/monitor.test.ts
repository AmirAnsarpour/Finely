import { expect, test } from "bun:test";
import { isBusy } from "@/lib/errors";
import { matches, NO_FILTERS, type Transaction } from "@/lib/finance";
import { scrub } from "@/lib/monitor";

test("nothing private is left in a report", () => {
  const text = scrub('insert "ناهار با علی" 45,000 for ali@x.io at https://a.supabase.co/rest?note=x id 1b4e28ba-2fa1-11d2-883f-0016d3cca427 مبلغ ۴۵۰۰۰'); for (const secret of ["ناهار", "علی", "45", "ali@", "supabase", "1b4e", "۴۵"]) expect(text).not.toContain(secret); expect(text).toContain("insert");
});
test("overloaded is told apart from broken", () => {
  for (const error of [{ message: "TypeError: Failed to fetch" }, { message: "TypeError: Server is busy (503)" }, { code: "57014", message: "canceling statement due to statement timeout" }, { code: "PGRST003" }, { code: "53300" }, { name: "AuthRetryableFetchError" }, { status: 429 }]) expect(isBusy(error)).toBe(true);
  for (const error of [{ code: "23505" }, { code: "42501", message: "permission denied" }, { code: "PGRST202" }, { status: 400, code: "invalid_credentials" }, null]) expect(isBusy(error)).toBe(false);
});
test("the search on the device follows the same rules", () => {
  const row: Transaction = { id: "1", transaction_type: "transfer", amount: 5, occurred_on: "2026-12-05", note: "پس‌انداز", tags: ["سفر"], account_id: "a", to_account_id: "b", category_id: null }; const book = { accounts: [], categories: [], tags: [] }; const is = (more: object) => matches(row, { ...NO_FILTERS, ...more }, book);
  expect(is({})).toBe(true); expect(is({ account: "b" })).toBe(true); expect(is({ account: "c" })).toBe(false); expect(is({ search: "سفر" })).toBe(true); expect(is({ search: "نان" })).toBe(false); expect(is({ from: "2026-12-06" })).toBe(false); expect(is({ type: "expense" })).toBe(false);
});
