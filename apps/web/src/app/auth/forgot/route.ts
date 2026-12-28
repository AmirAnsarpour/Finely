import { baseOf } from "@/lib/safe-next";
import { NextResponse, type NextRequest } from "next/server";
import { captchaOf, createAuthClient, mayTry } from "@/lib/supabase/auth";

export async function POST(request: NextRequest) {
  const form = await request.formData(); const email = String(form.get("email") ?? "").trim(); const back = (path: string) => NextResponse.redirect(new URL(path, baseOf(request)), { status: 303 });
  if (!await mayTry("reset", request, email)) return back("/forgot-password?error=rate");
  const supabase = await createAuthClient(request);
  const { error } = await supabase.auth.resetPasswordForEmail(email, { captchaToken: captchaOf(form), redirectTo: new URL("/auth/confirm?next=/reset-password", baseOf(request)).toString() });
  if (error) console.error({ service: "finely", feature: "auth", error: error.code });
  // The answer never reveals whether an account exists.
  return back(error?.name === "AuthRetryableFetchError" ? "/forgot-password?error=busy" : error?.code === "captcha_failed" ? "/forgot-password?error=captcha" : error?.status === 429 ? "/forgot-password?error=rate" : "/login?notice=reset-sent");
}
