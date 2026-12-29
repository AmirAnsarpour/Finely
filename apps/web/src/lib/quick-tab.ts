"use client";

import { useSyncExternalStore } from "react";
import { isMissing } from "@/lib/errors";
import { saveSettings } from "@/lib/settings";

// Which page has the fourth place in the phone's bar. Read from this device first, so the bar is right before the settings arrive.
const key = "finely.tab"; const fallback = "budgets"; const changed = "finely:tab";
const read = () => { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } };
const watch = (tell: () => void) => { window.addEventListener(changed, tell); return () => window.removeEventListener(changed, tell); };
export const useQuickTab = () => useSyncExternalStore(watch, read, () => fallback);
/** `undefined` comes from a database that does not keep it yet: then the device's own choice stays. */
export function rememberTab(tab: string | null | undefined) {
  if (tab === undefined || (tab ?? fallback) === read()) return;
  try { if (tab === null) localStorage.removeItem(key); else localStorage.setItem(key, tab); } catch { /* storage unavailable */ } window.dispatchEvent(new Event(changed));
}
export async function chooseTab(tab: string) { const old = read(); rememberTab(tab); try { await saveSettings({ quick_tab: tab }); } catch (error) { if (isMissing(error)) return; rememberTab(old); throw error; } }
