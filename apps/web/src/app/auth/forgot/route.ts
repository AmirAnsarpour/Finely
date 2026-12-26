import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const form = await request.formData(); const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(String(form.get("email") ?? "").trim(), { redirectTo: new URL("/auth/confirm?next=/reset-password", request.url).toString() });
  if (error) console.error({ service: "finely", feature: "auth", error: error.code });
  // The answer never reveals whether an account exists.
  return NextResponse.redirect(new URL(error?.status === 429 ? "/forgot-password?error=rate" : "/login?notice=reset-sent", request.url), { status: 303 });
}
