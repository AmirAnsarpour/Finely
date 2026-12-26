import { createBrowserClient } from "@supabase/ssr";
import { getSupabaseConfig } from "./config";
import { cachedSupabaseFetch } from "./cached-fetch";

export function createClient() {
  const { url, publishableKey } = getSupabaseConfig();
  return createBrowserClient(url, publishableKey, {
    db: { schema: "finely" },
    auth: { persistSession: true, autoRefreshToken: true },
    global: { fetch: cachedSupabaseFetch },
  });
}
