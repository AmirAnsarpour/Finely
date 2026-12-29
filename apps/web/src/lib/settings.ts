import { isMissing, must } from "@/lib/errors";
import { today } from "@/lib/dates";
import { currentUserId } from "@/lib/finance";
import { start } from "@/lib/start";
import { createClient } from "@/lib/supabase/client";

type Patch = { theme?: string; currency_code?: string; calendar_type?: string; week_start_day?: number; quick_tab?: string; ai?: boolean };
let queue: Promise<unknown> = Promise.resolve();
/** Saves one after the other, so quick changes cannot arrive in the wrong order. Does nothing for a visitor who is not signed in. */
export function saveSettings(patch: Patch) {
  const save = queue.then(async () => {
    const db = createClient(); const { data: { session } } = await db.auth.getSession(); if (!session) return;
    must(await db.from("user_settings").upsert({ user_id: session.user.id, ...patch }, { onConflict: "user_id" }));
  });
  queue = save.catch(() => {}); return save;
}

/** Money the user does not count on: until a day, on which it is free again, or for good. */
export type Reserve = { amount: number; until: string | null };
export const keptNow = ({ amount, until }: Reserve, now = today()): Reserve => until && until <= now ? { amount: 0, until: null } : { amount, until };
// On a database without the columns it is kept on the device.
const key = async () => `finely.reserve.${await currentUserId()}`;
async function onDevice(): Promise<Reserve> { try { const saved = JSON.parse(localStorage.getItem(await key()) ?? "null") as number | Reserve | null; return typeof saved === "number" ? { amount: saved, until: null } : saved ?? { amount: 0, until: null }; } catch { return { amount: 0, until: null }; } }
export async function loadReserve(): Promise<Reserve> {
  const settings = (await start())?.settings; if (!settings || settings.reserve === undefined || settings.reserve_until === undefined) { const own = await onDevice(); return keptNow(own.amount || !settings ? own : { amount: Number(settings.reserve ?? 0), until: null }); }
  return keptNow({ amount: Number(settings.reserve), until: settings.reserve_until });
}
export async function saveReserve({ amount, until }: Reserve) {
  const user_id = await currentUserId(); const result = await createClient().from("user_settings").upsert({ user_id, reserve: amount, reserve_until: until }, { onConflict: "user_id" });
  if (isMissing(result.error)) localStorage.setItem(await key(), JSON.stringify({ amount, until })); else { must(result); localStorage.removeItem(await key()); }
}
