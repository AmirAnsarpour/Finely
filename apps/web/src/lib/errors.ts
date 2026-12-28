import { report } from "@/lib/monitor";

type Result<T> = { data: T; error: { message: string; code?: string } | null };

/** Unwraps a Supabase result, throwing instead of leaving the error to be forgotten. */
export function must<T>(result: Result<T>) { if (result.error) throw result.error; return result.data; }

const codeOf = (error: unknown) => (error as { code?: string } | null)?.code ?? "";
/** True for a table, column or function this database does not have: one of the migrations has not been applied to it. */
export const isMissing = (error: unknown) => ["PGRST205", "42P01", "PGRST202", "42883", "PGRST204", "42703"].includes(codeOf(error));

/** The server is overloaded, too slow or out of reach. Trying again later can help; nothing is wrong with the request. */
export function isBusy(error: unknown) {
  const { code = "", message = "", name = "", status = 0 } = (error ?? {}) as { code?: string; message?: string; name?: string; status?: number };
  return name === "AuthRetryableFetchError" || status === 429 || status >= 502 || /^(57014|57P0\d|53\d{3}|08\w{3}|PGRST00[0-3])$/.test(String(code)) || /failed to fetch|load failed|networkerror|network request|fetch failed|server is busy|timed? ?out|aborted/i.test(message);
}

/** An error whose message is already written for the user. */
export class UserError extends Error {}

export function errorMessage(error: unknown) {
  if (error instanceof UserError) return error.message;
  const { code, message = "" } = (error ?? {}) as { code?: string; message?: string };
  console.error("[finely]", error);
  if (isBusy(error)) { report(error, /^\w{5,8}$/.test(code ?? "") ? code : "NETWORK"); return navigator.onLine === false ? "اینترنتت قطع است. چیزی که نوشته‌ای همین‌جا می‌ماند؛ وصل که شدی دوباره بزن." : "سرور الان شلوغ است و جواب نداد. چیزی که نوشته‌ای همین‌جا می‌ماند؛ چند لحظه بعد دوباره بزن."; }
  if (code === "FN004") return "به سقف تعداد این بخش رسیده‌ای. چند مورد قدیمی را حذف کن.";
  if (code === "FN005") return "خیلی پشت سر هم ذخیره کردی. یک دقیقه صبر کن و دوباره بزن.";
  if (code === "FN006") return "برای این کار باید تازه وارد شده باشی. رمزت را دوباره بنویس.";
  if (code === "FN007") return "زیردسته فقط یک سطح دارد و باید هم‌نوع دستهٔ اصلی باشد.";
  if (code === "FN001") return "تعداد فضاهای مشترکت به سقف رسیده است.";
  if (code === "FN002") return "این دعوت تمام شده یا عوض شده است. از کسی که فرستاده لینک تازه بگیر.";
  if (code === "FN003") return "این فضا پر است.";
  if (code === "captcha_failed") return "تأیید انسان بودن انجام نشد. صفحه را تازه کن و دوباره بزن.";
  if (isMissing(error)) return "این بخش هنوز روی دیتابیس فعال نشده است.";
  if (code === "23505") return "موردی با همین مشخصات از قبل وجود دارد.";
  if (code === "same_password") return "رمز جدید باید با رمز فعلی فرق کند.";
  if (code === "weak_password") return "این رمز ضعیف است. رمز بلندتر و ترکیبی انتخاب کن.";
  if (code === "42501" || code === "PGRST301" || /jwt|session/i.test(message)) return "نشستت منقضی شده است. دوباره وارد شو.";
  report(error);
  return "انجام نشد. کمی بعد دوباره امتحان کن.";
}
