import { isMissing, must } from "@/lib/errors";
import { currentUserId } from "@/lib/finance";
import { start } from "@/lib/start";
import { createClient } from "@/lib/supabase/client";

/** Every card the overview can show. */
export const CARDS = {
  pending: "منتظر تأیید تو", review: "مرور ماه", insights: "به چشم می‌آید", forecast: "پیش‌بینی موجودی", networth: "روند دارایی خالص", trend: "روند هزینه", recent: "تراکنش‌های اخیر",
  spend: "خرج این ماه", accounts: "حساب‌ها", budget: "بودجهٔ این ماه", people: "طلب و بدهی", goals: "هدف‌ها",
} as const;
export type CardId = keyof typeof CARDS;
export type Layout = { main: CardId[]; side: CardId[]; hidden: CardId[] };
export const DEFAULT_LAYOUT: Layout = { main: ["pending", "review", "insights", "forecast", "trend", "networth", "recent"], side: ["spend", "accounts", "budget", "people"], hidden: ["goals"] };

/** A saved layout may be older than the newest card, or name one that is gone. */
export function completeLayout(saved: unknown): Layout {
  const source = (saved && typeof saved === "object" ? saved : DEFAULT_LAYOUT) as Partial<Record<keyof Layout, unknown>>; const seen = new Set<string>();
  const pick = (part: keyof Layout) => (Array.isArray(source[part]) ? source[part] : []).filter((id): id is CardId => typeof id === "string" && Object.hasOwn(CARDS, id) && !seen.has(id) && Boolean(seen.add(id)));
  const layout: Layout = { main: pick("main"), side: pick("side"), hidden: pick("hidden") };
  for (const part of ["main", "side", "hidden"] as const) for (const id of DEFAULT_LAYOUT[part]) if (!seen.has(id)) layout[part].push(id);
  return layout;
}

// On a database without the column, the layout is kept on the device instead.
const key = async () => `finely.dashboard.${await currentUserId()}`;
export async function loadLayout() {
  const shared = await start(); if (shared) return completeLayout(shared.settings?.dashboard);
  const result = await createClient().from("user_settings").select("dashboard").eq("user_id", await currentUserId()).maybeSingle();
  if (!isMissing(result.error)) return completeLayout(must(result)?.dashboard);
  try { return completeLayout(JSON.parse(localStorage.getItem(await key()) ?? "null")); } catch { return DEFAULT_LAYOUT; }
}
let last: Promise<unknown> = Promise.resolve(); let turn = 0;
/** One after the other, so quick clicks cannot arrive in the wrong order; what a newer click replaced is not sent at all. Null goes back to the standard layout. */
export function saveLayout(layout: Layout | null) { const mine = ++turn; const save = last.then(() => mine === turn ? write(layout) : undefined); last = save.catch(() => {}); return save; }
async function write(layout: Layout | null) {
  const user_id = await currentUserId(); const result = await createClient().from("user_settings").upsert({ user_id, dashboard: layout }, { onConflict: "user_id" });
  if (isMissing(result.error)) { if (layout) localStorage.setItem(await key(), JSON.stringify(layout)); else localStorage.removeItem(await key()); } else must(result);
}

/** Moves a card one place; from the end of the first column it goes on into the second. */
export function moveCard(layout: Layout, id: CardId, offset: -1 | 1): Layout {
  const all: (CardId | null)[] = [...layout.main, null, ...layout.side]; const from = all.indexOf(id); const to = from + offset; if (from < 0 || to < 0 || to >= all.length) return layout;
  [all[from], all[to]] = [all[to], all[from]]; const split = all.indexOf(null);
  return { ...layout, main: all.slice(0, split) as CardId[], side: all.slice(split + 1) as CardId[] };
}
export const toggleCard = (layout: Layout, id: CardId): Layout => layout.hidden.includes(id)
  ? { ...layout, hidden: layout.hidden.filter((item) => item !== id), [DEFAULT_LAYOUT.side.includes(id) || id === "goals" ? "side" : "main"]: [...layout[DEFAULT_LAYOUT.side.includes(id) || id === "goals" ? "side" : "main"], id] }
  : { main: layout.main.filter((item) => item !== id), side: layout.side.filter((item) => item !== id), hidden: [...layout.hidden, id] };
