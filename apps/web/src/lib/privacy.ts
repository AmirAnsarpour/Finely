"use client";

import { useSyncExternalStore } from "react";
import { PRIVATE_KEY as key } from "@/lib/privacy-key";

const root = () => document.documentElement;
const watch = (changed: () => void) => { window.addEventListener("finely:private", changed); return () => window.removeEventListener("finely:private", changed); };
/** Amounts are hidden on this device, for looking at the page where others can see it. The real numbers are then not in the page at all. */
export const usePrivate = () => useSyncExternalStore(watch, () => root().hasAttribute("data-private"), () => false);
export function togglePrivate() {
  const on = root().toggleAttribute("data-private"); try { if (on) localStorage.setItem(key, "1"); else localStorage.removeItem(key); } catch { /* storage unavailable */ }
  window.dispatchEvent(new Event("finely:private"));
}
/** The same text with every digit replaced: nothing to read in the page itself, and as wide as the real one, so nothing moves. The styles blur it. */
export const mask = (text: string) => text.replace(/[۰-۹]/g, "۸");
