import { isMissing, must } from "@/lib/errors";
import { fromStart } from "@/lib/start";
import { createClient } from "@/lib/supabase/client";

/** What the server read from a bank message the user's phone sent. The message itself is not kept. */
export type Arrival = { id: string; transaction_type: "income" | "expense"; amount: number; occurred_on: string; /** Last four digits of the card or account. */ account: string | null; balance: number | null };

/** Empty when nothing waits, and on a database that does not have the inbox yet. */
export const loadInbox = () => fromStart<Arrival[]>((shared) => shared.inbox, async () => []);
/** Recorded or refused. The row stays a few days, so the same message sent twice does not come back. */
export async function settleArrival(id: string, back = false) { must(await createClient().from("inbox").update({ settled_at: back ? null : new Date().toISOString() }).eq("id", id)); }

export type InboxKey = { created_at: string; used_at: string | null };
/** Null when the database does not have the inbox yet. */
export async function loadInboxKey(): Promise<{ key: InboxKey | null } | null> {
  const result = await createClient().from("inbox_keys").select("created_at,used_at").maybeSingle(); if (isMissing(result.error)) return null;
  return { key: must(result) as InboxKey | null };
}
export const newInboxKey = async () => must(await createClient().rpc("finely_new_inbox_key")) as string;
export async function dropInboxKey(user_id: string) { must(await createClient().from("inbox_keys").delete().eq("user_id", user_id)); }
