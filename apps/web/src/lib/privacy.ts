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
export const MASK = "•••";
