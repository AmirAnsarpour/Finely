"use client";

import { useEffect, useState } from "react";
import { useAiConfig, useUnits } from "@/components/ai-parts";
import { useCurrency } from "@/components/currency-provider";
import { Dialog, Loading } from "@/components/panel";
import { TransactionDialog } from "@/components/transaction-dialog";
import { runAnalysis } from "@/lib/ai-analysis";
import { loadBook } from "@/lib/finance";
import { useQuery } from "@/lib/hooks";
import { askApp, inApp } from "@/lib/native";
import { today } from "@/lib/dates";
import { recordDue } from "@/lib/recurring";
import { remind } from "@/lib/reminders";

/** Adds a transaction from any page: with the N key, the plus of the bottom bar, or from the shortcut of the installed app (/app?new=1). */
export function QuickAdd() {
  const [open, setOpen] = useState(false); const [text, setText] = useState<string>(); const { ready } = useCurrency();
  useEffect(() => {
    const url = new URL(location.href);
    const shared = url.searchParams.has("shared");
    const timer = shared || url.searchParams.has("new") ? setTimeout(() => {
      url.searchParams.delete("new"); url.searchParams.delete("shared"); history.replaceState(history.state, "", url);
      void (shared ? takeShared() : Promise.resolve(undefined)).then((message) => { setText(message); setOpen(true); });
    }) : undefined;
    const press = (event: KeyboardEvent) => {
      // event.code is the physical key, so it also works with a Persian keyboard layout. Browsers keep Ctrl/Cmd+N for themselves outside an installed app.
      if (event.code !== "KeyN" || event.altKey || event.shiftKey || event.repeat || document.querySelector("dialog[open]")) return;
      if (!(event.metaKey || event.ctrlKey) && (event.target as HTMLElement).closest("input, select, textarea, [contenteditable]")) return;
      event.preventDefault(); setText(undefined); setOpen(true);
    };
    const add = () => { setText(undefined); setOpen(true); };
    window.addEventListener("keydown", press); window.addEventListener("finely:add", add);
    return () => { clearTimeout(timer); window.removeEventListener("keydown", press); window.removeEventListener("finely:add", add); };
  }, []);
  return <><MonthlyAnalysis /><DailyWork />{open && ready && <QuickDialog text={text} onClose={() => setOpen(false)} />}</>;
}
/** The message public/sw.js put aside. Read once. */
async function takeShared() { try { if (inApp()) return await askApp("shared") ?? undefined; const cache = await caches.open("finely-share"); const kept = await cache.match("/shared-text"); await caches.delete("finely-share"); return await kept?.text(); } catch { return undefined; } }
function QuickDialog({ text, onClose }: { text?: string; onClose: () => void }) {
  const { calendar } = useCurrency(); const { data, error, reload } = useQuery(loadBook[calendar]);
  return data ? <TransactionDialog book={data} text={text} onClose={onClose} onSaved={reload} /> : error ? <Dialog title="ثبت تراکنش" onClose={onClose}><Loading error={error} retry={reload} /></Dialog> : null; // a loading window that is swapped for the form would flicker
}

let recorded = "";
/** Records due recurring transactions and shows reminders: on opening, on coming back to the tab, and hourly for a tab left open. */
function DailyWork() {
  const { ready, price } = useCurrency();
  useEffect(() => {
    if (!ready) return;
    const work = async () => {
      if (document.visibilityState === "hidden") return;
      const day = today(); if (recorded !== day) { recorded = day; await recordDue().catch((error) => { recorded = ""; throw error; }); }
    };
    const tick = () => void work().catch((error) => console.error("[finely]", error)).then(() => remind(price)).catch((error) => console.error("[finely]", error));
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") void navigator.serviceWorker.register("/sw.js").catch((error) => console.error("[finely]", error)); // takes in messages shared from the phone
    tick(); const timer = setInterval(tick, 3_600_000); document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, [ready, price]);
  return null;
}

let checked = false;
/** Once per visit: writes this month's analysis if the user asked for that and there is none yet. */
function MonthlyAnalysis() {
  const config = useAiConfig(); const { ready } = useCurrency(); const units = useUnits();
  useEffect(() => {
    if (checked || !config || !ready) return;
    checked = true; if (config.autoMonthly) void runAnalysis(units, true).catch((error) => console.error("[finely]", error));
  }, [config, ready, units]);
  return null;
}
