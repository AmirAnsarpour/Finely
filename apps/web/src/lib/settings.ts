import { isMissing, must } from "@/lib/errors";
import { currentUserId } from "@/lib/finance";
import { start } from "@/lib/start";
import { createClient } from "@/lib/supabase/client";

type Patch = { theme?: string; currency_code?: string; calendar_type?: string; week_start_day?: number };
let queue: Promise<unknown> = Promise.resolve();
/** Saves one after the other, so quick changes cannot arrive in the wrong order. Does nothing for a visitor who is not signed in. */
export function saveSettings(patch: Patch) {
  const save = queue.then(async () => {
    const db = createClient(); const { data: { session } } = await db.auth.getSession(); if (!session) return;
    must(await db.from("user_settings").upsert({ user_id: session.user.id, ...patch }, { onConflict: "user_id" }));
  });
  queue = save.catch(() => {}); return save;
}

// Money the user does not count on. On a database without the column it is kept on the device.
const key = async () => `finely.reserve.${await currentUserId()}`;
export async function loadReserve() { const shared = await start(); return shared ? Number(shared.settings?.reserve ?? 0) : Number(localStorage.getItem(await key()) ?? 0) || 0; }
export async function saveReserve(reserve: number) { const user_id = await currentUserId(); const result = await createClient().from("user_settings").upsert({ user_id, reserve }, { onConflict: "user_id" }); if (isMissing(result.error)) localStorage.setItem(await key(), String(reserve)); else must(result); }
