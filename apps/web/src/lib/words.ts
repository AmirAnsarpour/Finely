const ONES = ["", "یک", "دو", "سه", "چهار", "پنج", "شش", "هفت", "هشت", "نه", "ده", "یازده", "دوازده", "سیزده", "چهارده", "پانزده", "شانزده", "هفده", "هجده", "نوزده"];
const TENS = ["", "", "بیست", "سی", "چهل", "پنجاه", "شصت", "هفتاد", "هشتاد", "نود"];
const HUNDREDS = ["", "صد", "دویست", "سیصد", "چهارصد", "پانصد", "ششصد", "هفتصد", "هشتصد", "نهصد"];
const SIZES = ["", "هزار", "میلیون", "میلیارد", "هزار میلیارد", "میلیون میلیارد"];

const below = (value: number) => [HUNDREDS[Math.floor(value / 100)], ...(value % 100 < 20 ? [ONES[value % 100]] : [TENS[Math.floor(value % 100 / 10)], ONES[value % 10]])].filter(Boolean).join(" و ");
/** A whole number in Persian words, the way a cheque wants it. */
export function inWords(value: number) {
  if (!value) return "صفر"; const groups: string[] = []; let rest = Math.abs(Math.round(value));
  for (let size = 0; rest; size++, rest = Math.floor(rest / 1000)) if (rest % 1000) groups.unshift(size === 1 && rest % 1000 === 1 ? "هزار" : `${below(rest % 1000)} ${SIZES[size]}`.trim());
  return groups.join(" و ");
}
