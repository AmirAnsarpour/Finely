type Result<T> = { data: T; error: { message: string; code?: string } | null };

/** Unwraps a Supabase result, throwing instead of leaving the error to be forgotten. */
export function must<T>(result: Result<T>) { if (result.error) throw result.error; return result.data; }

/** An error whose message is already written for the user. */
export class UserError extends Error {}

export function errorMessage(error: unknown) {
  if (error instanceof UserError) return error.message;
  const { code, message = "" } = (error ?? {}) as { code?: string; message?: string };
  console.error("[finely]", error);
  if (code === "23505") return "موردی با همین مشخصات از قبل وجود دارد.";
  if (code === "same_password") return "رمز جدید باید با رمز فعلی فرق کند.";
  if (code === "weak_password") return "این رمز ضعیف است. رمز بلندتر و ترکیبی انتخاب کن.";
  if (code === "42501" || code === "PGRST301" || /jwt|session/i.test(message)) return "نشستت منقضی شده است. دوباره وارد شو.";
  if (/fetch|network/i.test(message)) return "ارتباط با سرور برقرار نشد. اینترنتت را بررسی کن.";
  return "انجام نشد. کمی بعد دوباره امتحان کن.";
}
