import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseConfig } from "./config";

/** Reads and writes past row level security. Null when the secret key is not set, so whatever uses it has to be optional. */
export function serviceClient() {
  const secret = process.env.SUPABASE_SECRET_KEY; if (!secret) return null;
  return createClient(getSupabaseConfig().url, secret, { db: { schema: "finely" }, auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store", signal: init?.signal ?? AbortSignal.timeout(8_000) }) } });
}
