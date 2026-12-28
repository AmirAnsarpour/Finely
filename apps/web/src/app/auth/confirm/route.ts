import { type EmailOtpType } from "@supabase/supabase-js";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { baseOf, safeNext } from "@/lib/safe-next";

/** Accepts both email link styles: `token_hash` from a custom template and `code` from Supabase's default one. */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const tokenHash = searchParams.get("token_hash"); const type = searchParams.get("type") as EmailOtpType | null; const code = searchParams.get("code");
  const supabase = await createClient();
  const result = tokenHash && type ? await supabase.auth.verifyOtp({ type, token_hash: tokenHash }) : code ? await supabase.auth.exchangeCodeForSession(code) : null;
  return NextResponse.redirect(result && !result.error ? safeNext(searchParams.get("next"), baseOf(request)) : new URL("/login?error=confirm", baseOf(request)));
}
