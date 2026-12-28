import { expect, test } from "bun:test";
import { addJalaliMonths, dateParts, daysInMonth, monthEnd, monthStart, shiftMonth } from "@/lib/dates";
import { safeNext } from "@/lib/safe-next";

test("Jalali months keep their day and clamp to shorter months", () => {
  expect(dateParts("2026-12-26", "jalali")).toEqual({ y: 1405, m: 10, d: 5 });
  const start = "2026-04-20"; expect(dateParts(start, "jalali")).toEqual({ y: 1405, m: 1, d: 31 });
  for (const [count, month, day] of [[1, 2, 31], [6, 7, 30], [11, 12, 29], [12, 1, 31]]) { const { m, d } = dateParts(addJalaliMonths(start, count), "jalali"); expect([m, d]).toEqual([month, day]); }
  expect(daysInMonth("1403-12", "jalali")).toBe(30); expect(daysInMonth("1404-12", "jalali")).toBe(29);
  expect(shiftMonth("1405-01", -1)).toBe("1404-12"); expect(shiftMonth("1405-12", 1)).toBe("1406-01");
});

test("months meet without a gap or an overlap", () => {
  for (const calendar of ["jalali", "gregorian"] as const) for (let key = calendar === "jalali" ? "1402-01" : "2023-01", index = 0; index < 48; index++, key = shiftMonth(key, 1)) {
    expect(Date.parse(monthStart(shiftMonth(key, 1), calendar)) - Date.parse(monthEnd(key, calendar))).toBe(86_400_000);
    expect(dateParts(monthStart(key, calendar), calendar).d).toBe(1); expect(dateParts(monthEnd(key, calendar), calendar).d).toBe(daysInMonth(key, calendar));
  }
});

test("a login redirect never leaves the site", () => {
  const base = "https://finely.app/auth";
  for (const next of ["https://evil.com", "//evil.com", "/\\evil.com", "/\t/evil.com", "javascript:alert(1)", null]) expect(safeNext(next, base).origin).toBe("https://finely.app");
  expect(safeNext("/app/spaces?join=1", base).href).toBe("https://finely.app/app/spaces?join=1");
});
