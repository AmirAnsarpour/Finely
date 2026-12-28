"use client";

import { useEffect } from "react";
import { useBusy } from "@/lib/busy";
import { dataChanged } from "@/lib/changes";
import { forgetStart } from "@/lib/start";

const clock = new Intl.DateTimeFormat("fa-IR", { hour: "2-digit", minute: "2-digit" }); const day = new Intl.DateTimeFormat("fa-IR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
/** While the server is overloaded: says how old the shown data is, and asks again with growing, uneven pauses so that everyone does not come back at once. */
export function BusyBanner() {
  const busy = useBusy(); const on = busy !== null;
  useEffect(() => {
    if (!on) return; let pause = 8_000; let timer: ReturnType<typeof setTimeout>;
    const again = () => { timer = setTimeout(() => { if (document.visibilityState === "visible") { forgetStart(); dataChanged(); pause = Math.min(120_000, pause * 2); } again(); }, pause * (.6 + Math.random() * .8)); };
    const online = () => { forgetStart(); dataChanged(); };
    again(); window.addEventListener("online", online); return () => { clearTimeout(timer); window.removeEventListener("online", online); };
  }, [on]);
  if (!busy) return null; const { from } = busy; const recent = from !== null && new Date(from).toDateString() === new Date().toDateString();
  return <p className="message is-warning busy" role="status"><b>{navigator.onLine === false ? "اینترنت نداری." : "سرور الان شلوغ است یا اینترنتت قطع شده."}</b> {from ? `چیزی که می‌بینی برای ${recent ? `ساعت ${clock.format(from)}` : day.format(from)} است. ` : ""}خرج تازه را همین حالا هم می‌توانی ثبت کنی.</p>;
}
