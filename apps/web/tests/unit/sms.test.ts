import { expect, test } from "bun:test";
import { looksLikeBank, parseBankSms } from "@/lib/sms";

const now = "2026-12-26"; // 5 Dey 1405
/** The shapes Iranian banks really send; numbers and accounts are made up. */
const messages: [string, string, Partial<ReturnType<typeof parseBankSms>>][] = [
  ["Mellat", "حساب1234567890\nبرداشت1,250,000\nمانده48,300,000\n05/10/03-14:22", { type: "expense", amount: 1_250_000, date: "2026-12-24", account: "7890" }],
  ["Melli", "انتقال:2,000,000-\nحساب:12345\nمانده:15,400,000\n1003-09:41", { type: "expense", amount: 2_000_000, date: "2026-12-24", account: "2345" }],
  ["Saman", "بانک سامان\nبرداشت مبلغ 850,000 ریال\nاز 849-810-1234567-1\nمانده 3,200,000\n1405/10/4\n18:05", { type: "expense", amount: 850_000, date: "2026-12-25" }],
  ["Pasargad", "123.8000.9876543.1\n+45,000,000\n10/01_08:15\nمانده: 61,000,000", { type: "income", amount: 45_000_000, date: "2026-12-22" }],
  ["Tejarat, Persian digits", "واریز به حساب ۶۵۴۳۲۱\nمبلغ: ۱۲٬۰۰۰٬۰۰۰ ریال\nموجودی: ۲۰٬۵۰۰٬۰۰۰\n۱۴۰۵/۰۹/۳۰ ۱۲:۱۰", { type: "income", amount: 12_000_000, date: "2026-12-21", account: "4321" }],
  ["Purchase with a card", "خرید\nکارت 6037****1122\nمبلغ 3,450,000 ریال\nمانده 9,000,000\n1405/10/05 20:11", { type: "expense", amount: 3_450_000, date: "2026-12-26", account: "1122" }],
  ["Toman", "بلو\nبرداشت پول\n۱۲۰٬۰۰۰ تومان از حساب شما کم شد\nموجودی ۵۰۰٬۰۰۰ تومان", { type: "expense", amount: 1_200_000, date: now }],
  ["Arabic letters and digits", "واريز\nمبلغ ٥٬٠٠٠٬٠٠٠ ريال\nكارت 1234", { type: "income", amount: 5_000_000 }],
];
for (const [name, text, wanted] of messages) test(`reads ${name}`, () => { expect(looksLikeBank(text)).toBe(true); expect(parseBankSms(text, now)).toMatchObject(wanted); });

test("never takes the balance for the amount", () => expect(() => parseBankSms("بانک نمونه\nمانده: 12,000,000 ریال", now)).toThrow());
test("refuses a one-time password", () => { const text = "رمز پویا: 482913\nخرید 1,200,000 ریال\nکارت 1234"; expect(looksLikeBank(text)).toBe(true); expect(() => parseBankSms(text, now)).toThrow(); });
test("an ordinary sentence is not a bank message", () => { for (const text of ["دیروز ۱۲۰ هزار تومن ناهار", "ناهار 120000 تومان", "قبض برق"]) expect(looksLikeBank(text)).toBe(false); });
