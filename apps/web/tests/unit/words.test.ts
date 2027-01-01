import { expect, test } from "bun:test";
import { inWords } from "@/lib/words";

test("amounts in words, as on a cheque", () => {
  expect([0, 7, 15, 20, 21, 100, 110, 999, 1000, 1001, 2500].map(inWords)).toEqual(["صفر", "هفت", "پانزده", "بیست", "بیست و یک", "صد", "صد و ده", "نهصد و نود و نه", "هزار", "هزار و یک", "دو هزار و پانصد"]);
  expect(inWords(4_000_000)).toBe("چهار میلیون"); expect(inWords(1_001_000)).toBe("یک میلیون و هزار"); expect(inWords(12_345_678_901)).toBe("دوازده میلیارد و سیصد و چهل و پنج میلیون و ششصد و هفتاد و هشت هزار و نهصد و یک"); expect(inWords(9_007_199_254_740_991)).toStartWith("نه میلیون میلیارد و هفت هزار میلیارد");
});
