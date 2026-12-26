import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safe-next";

export async function POST(request: NextRequest) {
  const form = await request.formData(); const next = form.get("next");
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email: String(form.get("email") ?? "").trim(), password: String(form.get("password") ?? "") });
  if (error || !data.user) {
    const back = new URL("/login", request.url);
    back.searchParams.set("error", error?.code === "email_not_confirmed" ? "unconfirmed" : error?.status === 429 ? "rate" : error?.code === "invalid_credentials" || error?.status === 400 ? "credentials" : "unknown");
    if (typeof next === "string") back.searchParams.set("next", next);
    return NextResponse.redirect(back, { status: 303 });
  }
  const { data: profile } = await supabase.from("profiles").select("display_name").eq("id", data.user.id).maybeSingle();
  return NextResponse.redirect(profile?.display_name ? safeNext(typeof next === "string" ? next : null, request.url) : new URL("/onboarding", request.url), { status: 303 });
}
