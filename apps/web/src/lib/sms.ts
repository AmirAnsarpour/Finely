import { dateParts, jalaliDay } from "@/lib/dates";
import { UserError } from "@/lib/errors";

export type BankSms = { type: "income" | "expense"; /** In rial. */ amount: number; date: string; /** The last four digits of the card or account, when the message shows them. */ account: string | null; /** What the account held after it, in rial, when the message says so. */ balance: number | null };
/** Persian and Arabic digits and letters to one spelling, and no thousands separators inside numbers. */
const normalize = (text: string) => text
  .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x6f0)).replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660))
  .replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/[\u200c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, " ").replace(/[−–]/g, "-").replace(/(\d)[,٬،](?=\d{3})/g, "$1");
const IN = /واریز|دریافت|نشست|بستانکار|برگشت\s*(?:وجه|خرید|تراکنش)|سود\s*سپرده|حقوق/; const OUT = /برداشت|خرید|پرداخت|کسر|بدهکار|کارمزد|انتقال\s*(?:از|به)|قبض|شارژ/;

/** Whether a pasted text comes from a bank. Such a text is only ever read here and never sent to an AI service. */
export const looksLikeBank = (text: string) => { const clean = normalize(text); return /\d{4,}/.test(clean) && /مانده|موجودی|برداشت|واریز|کارت\s*[:*\d]|حساب\s*[:*\d]|بانک|رمز\s*(?:پویا|یکبار|دوم)/.test(clean); };

function dateOf(text: string, now: string) {
  const { y } = dateParts(now, "jalali");
  const full = text.match(/(?<!\d)(1[34]\d{2}|\d{2})[/.-](\d{1,2})[/.-](\d{1,2})(?!\d)/);
  if (full) { const year = Number(full[1]); const date = jalaliDay(year < 100 ? year + (year < 50 ? 1400 : 1300) : year, Number(full[2]), Number(full[3])); if (date && date <= now) return date; }
  const gregorian = text.match(/(?<!\d)(20\d{2})[/.-](\d{1,2})[/.-](\d{1,2})(?!\d)/);
  if (gregorian) { const date = `${gregorian[1]}-${gregorian[2].padStart(2, "0")}-${gregorian[3].padStart(2, "0")}`; if (!Number.isNaN(Date.parse(date)) && date <= now) return date; }
  // Only month and day, as in 10/04-14:30 or 1004-14:30: the latest such day that is not in the future.
  const short = text.match(/(?<!\d|[/.:])(\d{1,2})\/(\d{1,2})(?![\d/])/) ?? text.match(/(?<!\d)(\d{2})(\d{2})[-_\s]+\d{1,2}:\d{2}/);
  if (short) for (const year of [y, y - 1]) { const date = jalaliDay(year, Number(short[1]), Number(short[2])); if (date && date <= now) return date; }
  return now;
}

const digitsOf = (text: string) => { const found = text.match(/(?:کارت|حساب|سپرده|از|به)\s*(?:شماره)?\s*[:.]?\s*((?:[\d*xX.-]){4,26})/)?.[1].replace(/[^\d]/g, "") ?? ""; return found.length >= 4 ? found.slice(-4) : null; };
/** The balance a message ends with. `toman` is the unit of the rest of the message, for a balance without one. */
function balanceIn(text: string, toman = false) {
  const found = text.match(/(?:مانده|موجودی)[^\d\n]{0,30}?\n?[^\d\n]{0,10}?([+-]?)\s?(\d+)([+-]?)\s*(ریال|تومان|تومن)?/); if (!found) return null;
  return Number(found[2]) * (found[1] === "-" || found[3] === "-" ? -1 : 1) * (found[4] ? found[4] === "ریال" ? 1 : 10 : toman ? 10 : 1);
}
/** Only the balance, for a message whose transaction does not matter. */
export function readBalance(message: string) { const text = normalize(message); const balance = balanceIn(text, /تومان|تومن/.test(text) && !/ریال/.test(text)); return balance === null ? null : { balance, account: digitsOf(text) }; }

/** Reads one message of an Iranian bank. The balance it mentions is never taken for the amount. */
export function parseBankSms(message: string, now: string): BankSms {
  const text = normalize(message);
  if (/رمز\s*(?:پویا|یکبار|یک\s*بار|دوم)|کد\s*(?:تایید|تأیید|فعال)/.test(text)) throw new UserError("این پیامک رمز است، نه تراکنش. پیامک واریز یا برداشت را بچسبان.");
  // What follows "balance" up to the end of its number is out of the question.
  const rest = text.replace(/(?:مانده|موجودی)[^\d\n]{0,30}\n?[^\d\n]{0,10}[+-]?\d+(?:\.\d+)?[+-]?/g, " "); const found: { amount: number; sign: string; score: number; at: number; end: number }[] = [];
  for (const match of rest.matchAll(/([+-]?)\s?(?<![\d/.*xX-]|\d:)(\d{3,15})(?![\d/:.*xX])([+-]?)(?!\d)/g)) {
    const at = match.index; const end = at + match[0].length; const before = rest.slice(Math.max(0, at - 28), at).split("\n").slice(-2).join(" "); const after = rest.slice(end, end + 12); const line = rest.slice(rest.lastIndexOf("\n", at) + 1, at);
    const sign = match[1] || (match[3] && !/^\s*\d/.test(after) ? match[3] : ""); let score = 0;
    if (sign) score += 4; if (/^\s*(?:ریال|تومان|تومن)/.test(after)) score += 5; if (/مبلغ\W*$/.test(before)) score += 5; if (/(?:واریز|برداشت|خرید|انتقال|پرداخت|کسر|قبض)\D{0,14}$/.test(before)) score += 4;
    if (/(?:حساب|کارت|سپرده|پیگیری|ارجاع|سند|پایانه|شماره|کد|شبا)\D{0,8}$/.test(line)) score -= 8; if (match[2].startsWith("0")) score -= 6; if (/^[-_\s]+\d{1,2}:\d{2}/.test(match[3] + after)) score -= 8;
    found.push({ amount: Number(match[2]), sign, score, at, end });
  }
  const best = found.sort((a, b) => b.score - a.score || a.at - b.at)[0];
  if (!best || best.score < 3 || !(best.amount > 0)) throw new UserError("مبلغی در این پیامک پیدا نشد. فرم را دستی پر کن.");
  const toman = /^\s*(?:تومان|تومن)/.test(rest.slice(best.end, best.end + 12)); const word = (pattern: RegExp) => { const at = rest.search(pattern); return at < 0 ? Infinity : at; };
  const type = best.sign === "+" ? "income" : best.sign === "-" ? "expense" : word(IN) < word(OUT) ? "income" : "expense";
  return { type, amount: best.amount * (toman ? 10 : 1), date: dateOf(rest, now), account: digitsOf(text), balance: balanceIn(text, toman) };
}

// Which account a card number belongs to is learned from the user's own choice, and stays on this device.
const key = "finely.sms.accounts";
const read = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(key) ?? "{}"); } catch { return {}; } };
export const accountFor = (digits: string | null) => digits ? read()[digits] : undefined;
export function rememberAccount(digits: string, id: string) { try { localStorage.setItem(key, JSON.stringify({ ...read(), [digits]: id })); } catch { /* storage unavailable */ } }
