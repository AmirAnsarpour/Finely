import DateObject from "react-date-object";
import persian from "react-date-object/calendars/persian";

export type Calendar = "jalali" | "gregorian";
type Parts = { y: number; m: number; d: number };

const MONTHS: Record<Calendar, string[]> = {
  jalali: ["فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور", "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند"],
  gregorian: ["ژانویه", "فوریه", "مارس", "آوریل", "مه", "ژوئن", "ژوئیه", "اوت", "سپتامبر", "اکتبر", "نوامبر", "دسامبر"],
};
const jalaliFormat = new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn", { year: "numeric", month: "numeric", day: "numeric", timeZone: "UTC" });
const partsCache = new Map<string, Parts>();
const digits = new Intl.NumberFormat("fa-IR", { useGrouping: false });
const pad = (value: number) => String(value).padStart(2, "0");

/** Dates are stored as local calendar days (YYYY-MM-DD). Never derive one with toISOString(): that is a UTC day. */
export function toIso(date: Date) { return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`; }
export function today() { return toIso(new Date()); }

export function dateParts(iso: string, calendar: Calendar): Parts {
  if (calendar === "gregorian") { const [y, m, d] = iso.split("-").map(Number); return { y, m, d }; }
  const cached = partsCache.get(iso);
  if (cached) return cached;
  const found = Object.fromEntries(jalaliFormat.formatToParts(new Date(`${iso}T00:00:00Z`)).map((part) => [part.type, part.value]));
  const parts = { y: Number(found.year), m: Number(found.month), d: Number(found.day) };
  partsCache.set(iso, parts);
  return parts;
}

export function formatDate(iso: string, calendar: Calendar) {
  const { y, m, d } = dateParts(iso, calendar);
  return `${digits.format(d)} ${MONTHS[calendar][m - 1]} ${digits.format(y)}`;
}

/** A month is keyed as "YYYY-MM" in the chosen calendar, so keys sort chronologically. */
export function monthKey(iso: string, calendar: Calendar) { const { y, m } = dateParts(iso, calendar); return `${y}-${pad(m)}`; }
export function shiftMonth(key: string, offset: number) {
  const [y, m] = key.split("-").map(Number); const index = y * 12 + m - 1 + offset;
  return `${Math.floor(index / 12)}-${pad(index % 12 + 1)}`;
}
export function monthName(key: string, calendar: Calendar) { return MONTHS[calendar][Number(key.split("-")[1]) - 1]; }
export function monthLabel(key: string, calendar: Calendar) { return `${monthName(key, calendar)} ${digits.format(Number(key.split("-")[0]))}`; }

function jalaliToIso(y: number, m: number, d: number) {
  return toIso(new DateObject({ calendar: persian, year: y, month: m, day: d }).toDate());
}
export function daysInMonth(key: string, calendar: Calendar) {
  const [y, m] = key.split("-").map(Number);
  if (calendar === "gregorian") return new Date(y, m, 0).getDate();
  if (m <= 6) return 31;
  if (m <= 11) return 30;
  return dateParts(jalaliToIso(y, 12, 30), "jalali").m === 12 ? 30 : 29;
}

/** Instalments fall due on the same Jalali day each month, clamped to shorter months. Display calendar never moves a due date. */
export function addJalaliMonths(iso: string, count: number) {
  const { d } = dateParts(iso, "jalali");
  const key = shiftMonth(monthKey(iso, "jalali"), count);
  const [y, m] = key.split("-").map(Number);
  return jalaliToIso(y, m, Math.min(d, daysInMonth(key, "jalali")));
}
