"use client";

import { useSyncExternalStore } from "react";

/** While the server does not answer: when the shown data is from. Null in ordinary times. */
export type Busy = { /** Null when there is nothing saved to show. */ from: number | null } | null;
let state: Busy = null;
const watch = (changed: () => void) => { window.addEventListener("finely:busy", changed); return () => window.removeEventListener("finely:busy", changed); };
export function setBusy(next: Busy) { if (state?.from === next?.from && Boolean(state) === Boolean(next)) return; state = next; window.dispatchEvent(new Event("finely:busy")); }
export const isBusyNow = () => state !== null;
export const useBusy = () => useSyncExternalStore(watch, () => state, () => null);
