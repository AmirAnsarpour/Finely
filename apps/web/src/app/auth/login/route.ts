import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseConfig } from "@/lib/supabase/config";

export async function POST(request: NextRequest) {
  const form = await request.formData();
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  const { url, publishableKey } = getSupabaseConfig();
  const response = NextResponse.redirect(new URL("/onboarding", request.url), { status: 303 });

  const supabase = createServerClient(url, publishableKey, {
    db: { schema: "finely" },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  const redirectTo = (path: string) => {
    if (new URL(path, request.url).pathname === response.headers.get("location")) return response;
    const redirect = NextResponse.redirect(new URL(path, request.url), { status: 303 });
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  };

  const signIn = await supabase.auth.signInWithPassword({ email, password });
  if (!signIn.error && signIn.data.user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("display_name")
      .eq("id", signIn.data.user.id)
      .maybeSingle();
    return redirectTo(profile?.display_name ? "/app" : "/onboarding");
  }

  const signUp = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: new URL("/auth/confirm?next=/onboarding", request.url).toString() },
  });
  if (signUp.error) return redirectTo("/login?error=credentials");
  if (signUp.data.session) return redirectTo("/onboarding");
  return redirectTo("/login?notice=confirm-email");
}
