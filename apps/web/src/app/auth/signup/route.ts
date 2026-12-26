import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const form = await request.formData(); const password = String(form.get("password") ?? "");
  const redirect = (path: string) => NextResponse.redirect(new URL(path, request.url), { status: 303 });
  if (password.length < 8) return redirect("/signup?error=weak");
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({ email: String(form.get("email") ?? "").trim(), password, options: { emailRedirectTo: new URL("/auth/confirm?next=/onboarding", request.url).toString() } });
  if (error) return redirect(`/signup?error=${error.code === "user_already_exists" ? "exists" : error.code === "weak_password" ? "weak" : error.status === 429 ? "rate" : "unknown"}`);
  return redirect(data.session ? "/onboarding" : "/login?notice=confirm-email");
}
