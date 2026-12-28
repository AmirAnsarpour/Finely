import { expect, test } from "bun:test";
import { guessColumns, guessUnit, readDay, readEntries, readNumber, readSheet } from "@/lib/sheet";
import { zip } from "../zip";

const csv = (...lines: string[]) => readSheet(new Blob([lines.join("\r\n")]));
const entriesOf = async (...lines: string[]) => { const sheet = await csv(...lines); const { header, columns } = guessColumns(sheet); return readEntries(sheet, header, columns, "expense"); };

test("reads an xlsx: shared and inline texts, dates, formulas, prefixes, empty cells, the longest sheet", async () => {
  const file = zip({
    "xl/workbook.xml": "<workbook><workbookPr/></workbook>", "xl/sharedStrings.xml": '<sst><si><t>تاریخ</t></si><si><r><t>مب</t></r><r><t xml:space="preserve">لغ</t></r></si><si><t>نان &amp; پنیر</t></si></sst>',
    "xl/styles.xml": '<styleSheet><numFmts><numFmt numFmtId="170" formatCode="[$-3000401]yyyy/mm/dd;@"/></numFmts><cellStyleXfs><xf numFmtId="14"/></cellStyleXfs><cellXfs><xf numFmtId="0"/><xf numFmtId="170"/><xf numFmtId="3"/></cellXfs></styleSheet>',
    "xl/worksheets/sheet1.xml": '<worksheet><sheetData><row><c t="inlineStr"><is><t>جمع</t></is></c></row></sheetData></worksheet>',
    "xl/worksheets/sheet2.xml": '<x:worksheet><x:sheetData><x:row r="1"><x:c r="A1" t="s"><x:v>0</x:v></x:c><x:c r="C1" t="s"><x:v>1</x:v></x:c><x:c r="D1" t="inlineStr"><x:is><x:t>شرح</x:t></x:is></x:c></x:row><x:row r="2"><x:c r="A2" s="1"><x:v>46382.5</x:v></x:c><x:c r="B2" s="1"/><x:c r="C2" s="2"><x:f>1+1</x:f><x:v>125000</x:v></x:c><x:c r="D2" t="s"><x:v>2</x:v></x:c></x:row></x:sheetData></x:worksheet>',
  });
  const sheet = await readSheet(new Blob([file])); expect(sheet).toEqual([["تاریخ", "", "مبلغ", "شرح"], ["2026-12-26", "", "125000", "نان & پنیر"]]); expect(guessColumns(sheet)).toEqual({ header: 0, columns: { date: 0, amount: 2, note: 3 } });
});
test("reads csv with quotes, another separator and an old Persian encoding", async () => {
  expect(await csv('﻿تاریخ;مبلغ;شرح', '1405/01/02;"1;000";"گفت ""بله""\nو رفت"')).toEqual([["تاریخ", "مبلغ", "شرح"], ["1405/01/02", "1;000", 'گفت "بله"\nو رفت']]);
  expect(await readSheet(new Blob([Uint8Array.from([0xcf, 0xc7, 0xcf, 0x2c, 0x61, 0x0a, 0x31, 0x2c, 0x32])]))).toEqual([["داد", "a"], ["1", "2"]]);
});
test("reads the web page a bank calls Excel, and explains a real old file", async () => {
  expect(await csv("<html><table><tr><th>تاریخ</th><th>بدهکار</th></tr><tr><td><b>1405/01/02</b></td><td>5&nbsp;000</td></tr></table>")).toEqual([["تاریخ", "بدهکار"], ["1405/01/02", "5 000"]]);
  expect(readSheet(new Blob([Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0])]))).rejects.toThrow("xlsx"); expect(csv("سلام", "خوبی")).rejects.toThrow("جدولی");
});
test("reads dates in every usual form", () => {
  for (const text of ["1405/10/05", "۱۴۰۵/۱۰/۵ 12:30", "05/10/05", "14051005", "5 دی 1405", "۵ دی‌ماه ۱۴۰۵", "2026-12-26T10:00:00Z", "26/12/2026", "12/26/2026", "05/10/1405", "46382"]) expect([text, readDay(text)]).toEqual([text, "2026-12-26"]);
  for (const text of ["", "جمع", "1405/13/01", "1405/12/31", "2026-02-30", "12"]) expect([text, readDay(text)]).toEqual([text, null]);
});
test("reads numbers in every usual form", () => { for (const [text, wanted] of [["1,250,000 ریال", 1_250_000], ["۱٬۲۵۰٬۰۰۰", 1_250_000], ["1.250.000", 1_250_000], ["-5000", -5000], ["5000-", -5000], ["(5,000)", -5000], ["12.5", 12.5], ["1.2E+7", 12_000_000], ["", null], ["ندارد", null]] as const) expect([text, readNumber(text)]).toEqual([text, wanted]); });

test("finds the columns under a title, and what each row is", async () => {
  const { entries, skipped } = await entriesOf("گزارش تراکنش‌ها,,,,,", "تاریخ,نوع تراکنش,مبلغ (تومان),دسته بندی,زیر دسته,نام حساب,توضیحات", "1405/10/01,هزینه,\"120,000\",خوراک,کافه,ملت,قهوه", "1405/10/02,درآمد,5000000,حقوق,,ملت,", "1405/10/03,انتقال,1000,,,ملت,", "جمع,,5120000,,,,", "1405/10/04,هزینه,0,خوراک,,,");
  expect(entries).toEqual([{ type: "expense", amount: 120000, date: "2026-12-22", category: "خوراک", sub: "کافه", account: "ملت", to: "", note: "قهوه", tags: [] }, { type: "income", amount: 5000000, date: "2026-12-23", category: "حقوق", sub: "", account: "ملت", to: "", note: "", tags: [] }]); expect(skipped).toEqual({ date: 1, amount: 1, transfer: 1 });
});
test("a bank statement with two amount columns, and one with signs", async () => {
  expect((await entriesOf("ردیف,تاریخ,شرح,واریز,برداشت,مانده", "1,1405/10/01,خرید,0,\"50,000\",10", "2,1405/10/02,حقوق,\"90,000\",0,100")).entries.map((item) => [item.type, item.amount])).toEqual([["expense", 50000], ["income", 90000]]);
  const signed = await entriesOf("date,amount,description", "2026-12-01,-500,x", "2026-12-02,700,y"); expect(signed.entries.map((item) => item.type)).toEqual(["expense", "income"]); expect(signed.assumed).toBe(0); expect((await entriesOf("تاریخ,مبلغ", "1405/10/01,5")).assumed).toBe(1);
});
test("reads back what this site exports", async () => {
  const lines = ['"تاریخ","تاریخ میلادی","نوع","دسته","حساب","به حساب","یادداشت","برچسب‌ها","مبلغ (ریال)"', '"۵ دی ۱۴۰۵","2026-12-26","انتقال","","بانک","نقدی","","سفر، کار","2000"', '"۵ دی ۱۴۰۵","2026-12-26","هزینه","خوراک","بانک","","\'-یک","","3000"']; expect(guessUnit(await csv(...lines))).toBe("IRR");
  expect((await entriesOf(...lines)).entries).toMatchObject([{ type: "transfer", account: "بانک", to: "نقدی", tags: ["سفر", "کار"], amount: 2000 }, { type: "expense", category: "خوراک", note: "-یک", amount: 3000 }]);
});
