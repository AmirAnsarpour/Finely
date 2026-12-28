import { baseOf } from "@/lib/safe-next";
import { NextResponse, type NextRequest } from "next/server";
import { captchaOf, createAuthClient, mayTry } from "@/lib/supabase/auth";

export async function POST(request: NextRequest) {
  const form = await request.formData(); const password = String(form.get("password") ?? "");
  const redirect = (path: string) => NextResponse.redirect(new URL(path, baseOf(request)), { status: 303 });
  if (password.length < 8) return redirect("/signup?error=weak");
  // A field people do not see. Whatever fills it in is told that all went well.
  if (form.get("website")) return redirect("/login?notice=confirm-email");
  const email = String(form.get("email") ?? "").trim(); if (!await mayTry("signup", request, email)) return redirect("/signup?error=rate");
  const supabase = await createAuthClient(request);
  const { data, error } = await supabase.auth.signUp({ email, password, options: { captchaToken: captchaOf(form), emailRedirectTo: new URL("/auth/confirm?next=/onboarding", baseOf(request)).toString() } });
  if (error) return redirect(`/signup?error=${error.name === "AuthRetryableFetchError" ? "busy" : error.code === "captcha_failed" ? "captcha" : error.code === "user_already_exists" ? "exists" : error.code === "weak_password" ? "weak" : error.status === 429 ? "rate" : "unknown"}`);
  return redirect(data.session ? "/onboarding" : "/login?notice=confirm-email");
}
