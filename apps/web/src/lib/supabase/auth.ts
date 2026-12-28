import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { getSupabaseConfig } from "./config";
import { addressOf, allowed } from "./watch";

/**
 * For the login, sign-up and reset forms. Supabase limits how often one address may try, but these requests all come from
 * this server's address: without the visitor's own one, a busy evening would lock everybody out together.
 * Works after "IP address forwarding" is turned on in the dashboard; AUTH_FORWARD_IP says that it is.
 */
export async function createAuthClient(request: NextRequest) {
  const jar = await cookies(); const { url, publishableKey } = getSupabaseConfig(); const secret = process.env.SUPABASE_SECRET_KEY; const address = addressOf(request.headers); const forward = process.env.AUTH_FORWARD_IP === "1" && secret && address;
  return createServerClient(url, forward ? secret! : publishableKey, { global: forward ? { headers: { "Sb-Forwarded-For": address } } : undefined, cookies: { getAll: () => jar.getAll(), setAll: (list) => list.forEach(({ name, value, options }) => jar.set(name, value, options)) } });
}
/** The proof from the captcha box, if there is one. Supabase checks it. */
export const captchaOf = (form: FormData) => String(form.get("cf-turnstile-response") ?? "") || undefined;

const MINUTES = 60;
/** Two counters. The one per email is strict. The one per address is wide, because a mobile operator puts thousands of people behind one. */
export async function mayTry(what: "login" | "signup" | "reset", request: NextRequest, email: string) {
  const [perEmail, perAddress] = { login: [10, 300], signup: [5, 60], reset: [4, 60] }[what];
  const answers = await Promise.all([allowed(`${what}/email`, email, perEmail, 15 * MINUTES), allowed(`${what}/address`, addressOf(request.headers), perAddress, 15 * MINUTES)]); return answers.every(Boolean);
}
