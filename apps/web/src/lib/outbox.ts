"use client";

import { useSyncExternalStore } from "react";
import { dataChanged } from "@/lib/changes";
import { errorMessage, isBusy, must } from "@/lib/errors";
import type { Transaction } from "@/lib/finance";
import { createClient } from "@/lib/supabase/client";

/**
 * New transactions that could not be sent. They stay on this device and go out by themselves when the server answers.
 * Each keeps the id it was given in the form, so sending one twice adds nothing twice.
 */
export type Waiting = { /** The first row's id. */ id: string; at: number; rows: (Transaction & { user_id: string })[]; /** The server said no, and trying again will not change that. */ refused?: string };
const KEY = "finely.outbox."; const OWNER = "finely.owner"; const MAX = 500;
const EMPTY: Waiting[] = []; let known: { text: string | null; list: Waiting[] } = { text: null, list: EMPTY };

/** Whose data this device shows. Known without the server, also after a login has run out while offline. */
export const rememberOwner = (uid: string) => { try { if (localStorage.getItem(OWNER) !== uid) localStorage.setItem(OWNER, uid); } catch { /* storage unavailable */ } };
export const owner = () => { try { return localStorage.getItem(OWNER); } catch { return null; } };
export function readOutbox(): Waiting[] {
  try { const uid = owner(); const text = uid && localStorage.getItem(KEY + uid); if (!text) return EMPTY; if (text !== known.text) known = { text, list: JSON.parse(text) as Waiting[] }; return known.list; } catch { return EMPTY; }
}
const watch = (call: () => void) => { window.addEventListener("finely:outbox", call); window.addEventListener("storage", call); return () => { window.removeEventListener("finely:outbox", call); window.removeEventListener("storage", call); }; };
export const useOutbox = () => useSyncExternalStore(watch, readOutbox, () => EMPTY);
function write(change: (list: Waiting[]) => Waiting[]) {
  const uid = owner(); if (!uid) throw new Error("no owner"); const list = change(readOutbox());
  if (list.length) localStorage.setItem(KEY + uid, JSON.stringify(list)); else localStorage.removeItem(KEY + uid); window.dispatchEvent(new Event("finely:outbox"));
}
export function forgetOutbox() { try { for (const key of Object.keys(localStorage)) if (key.startsWith(KEY) || key === OWNER) localStorage.removeItem(key); } catch { /* storage unavailable */ } window.dispatchEvent(new Event("finely:outbox")); }

export const waitingOf = (id: string) => readOutbox().find((item) => item.rows.some((row) => row.id === id));
/** Throws when the device cannot keep it, so nobody is told that something is saved when it is not. */
export function keep(rows: Waiting["rows"], old?: string) {
  if (!old && readOutbox().length >= MAX) throw new Error("outbox is full");
  write((list) => { const item = { id: rows[0].id, at: Date.now(), rows }; return old ? list.map((entry) => entry.id === old ? { ...item, at: entry.at } : entry) : [...list, item]; }); dataChanged();
}
export function drop(id: string) { const item = readOutbox().find((entry) => entry.id === id); write((list) => list.filter((entry) => entry.id !== id)); dataChanged(); return item; }

let sending: Promise<void> | null = null;
/** Sends what waits, in order. Stops at the first sign that the server is away; one refused entry does not hold up the others. */
export function flush(again = false): Promise<void> {
  if (sending) return sending; if (!readOutbox().length) return Promise.resolve();
  const work = async () => {
    let sent = 0;
    try {
      const db = createClient(); const { data: { session } } = await db.auth.getSession(); if (!session || session.user.id !== owner()) return;
      for (const { id } of [...readOutbox()]) {
        // Read again: it may have been changed or taken back, here or in another tab, while the last one was under way.
        const item = readOutbox().find((entry) => entry.id === id); if (!item || item.refused && !again) continue; const before = JSON.stringify(item.rows);
        try {
          must(await db.from("transactions").upsert(item.rows, { onConflict: "id", ignoreDuplicates: true }).abortSignal(AbortSignal.timeout(15_000))); sent++;
          const now = readOutbox().find((entry) => entry.id === id); if (!now || JSON.stringify(now.rows) === before) write((list) => list.filter((entry) => entry.id !== id));
          else { must(await db.from("transactions").delete().in("id", item.rows.map((row) => row.id))); } // changed on the way: the newer one goes next time
        } catch (error) {
          const code = (error as { code?: string }).code ?? ""; if (isBusy(error) || code === "42501" || code.startsWith("PGRST3") || code === "FN005") return;
          const refused = code === "23503" ? "حساب یا دستهٔ این تراکنش دیگر نیست. بازش کن و یکی دیگر انتخاب کن." : errorMessage(error); write((list) => list.map((entry) => entry.id === id ? { ...entry, refused } : entry));
        }
      }
    } finally { if (sent) dataChanged(); }
  };
  // Two open tabs would otherwise send the same list at once.
  sending = (async () => { await (navigator.locks ? navigator.locks.request("finely.outbox", work) : work()); })().catch((error) => console.error("[finely]", error)).finally(() => { sending = null; }); return sending;
}
