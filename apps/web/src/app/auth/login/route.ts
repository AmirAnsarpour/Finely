import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { captchaOf, createAuthClient, mayTry } from "@/lib/supabase/auth";
import { baseOf, safeNext } from "@/lib/safe-next";

export async function POST(request: NextRequest) {
  const form = await request.formData(); const next = form.get("next");
  const email = String(form.get("email") ?? "").trim(); const free = await mayTry("login", request, email);
  const { data, error } = free ? await (await createAuthClient(request)).auth.signInWithPassword({ email, password: String(form.get("password") ?? ""), options: { captchaToken: captchaOf(form) } }) : { data: { user: null }, error: { code: "over_request_rate_limit", status: 429, name: "" } };
  if (error || !data.user) {
    const back = new URL("/login", baseOf(request));
    back.searchParams.set("error", error?.name === "AuthRetryableFetchError" ? "busy" : error?.code === "captcha_failed" ? "captcha" : error?.code === "email_not_confirmed" ? "unconfirmed" : error?.status === 429 ? "rate" : error?.code === "invalid_credentials" || error?.status === 400 ? "credentials" : "unknown");
    if (typeof next === "string") back.searchParams.set("next", next);
    return NextResponse.redirect(back, { status: 303 });
  }
  const { data: profile, error: unread } = await (await createClient()).from("profiles").select("display_name").eq("id", data.user.id).maybeSingle();
  return NextResponse.redirect(profile?.display_name || unread ? safeNext(typeof next === "string" ? next : null, baseOf(request)) : new URL("/onboarding", baseOf(request)), { status: 303 });
}
