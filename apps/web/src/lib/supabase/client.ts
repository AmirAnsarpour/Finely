import { createBrowserClient } from "@supabase/ssr";
import { getSupabaseConfig } from "./config";
import { cachedSupabaseFetch } from "./cached-fetch";

export function createClient() {
  const { url, publishableKey } = getSupabaseConfig();
  return createBrowserClient(url, publishableKey, {
    // No automatic retries: under load they are what keeps a server down. The page itself tries again, with growing pauses.
    db: { schema: "finely", retry: false },
    auth: { persistSession: true, autoRefreshToken: true },
    global: { fetch: cachedSupabaseFetch as typeof fetch },
  });
}
