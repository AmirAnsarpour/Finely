"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { AppButton } from "@/components/ui-controls";
import { useBusy } from "@/lib/busy";
import { flush, useOutbox } from "@/lib/outbox";

const number = new Intl.NumberFormat("fa-IR");
/** Says what still waits on this device, sends it as soon as that is possible, and keeps the pages that were visited ready for the next time without internet. */
export function OutboxBanner() {
  const outbox = useOutbox(); const busy = useBusy() !== null; const pathname = usePathname(); const [sending, setSending] = useState(false); const refused = outbox.filter((item) => item.refused); const waits = outbox.length > refused.length;
  useEffect(() => {
    const go = () => { if (document.visibilityState === "visible" && navigator.onLine !== false) void flush(); };
    if (!busy) go(); window.addEventListener("online", go); document.addEventListener("visibilitychange", go); const timer = waits ? setInterval(go, 45_000 + Math.random() * 30_000) : undefined;
    return () => { window.removeEventListener("online", go); document.removeEventListener("visibilitychange", go); clearInterval(timer); };
  }, [busy, waits]);
  useEffect(() => {
    if (!("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") return;
    const timer = setTimeout(() => void navigator.serviceWorker.ready.then((worker) => worker.active?.postMessage({ type: "keep", paths: [pathname] })), 3_000); return () => clearTimeout(timer);
  }, [pathname]);
  if (!outbox.length) return null; const send = async () => { setSending(true); await flush(true); setSending(false); };
  return <div className={`message busy outbox ${refused.length ? "is-error" : "is-warning"}`} role="status"><span>{waits && <><b>{number.format(outbox.length - refused.length)} مورد هنوز فرستاده نشده</b> و فقط روی همین دستگاه است. </>}{refused.length > 0 && <><b>{number.format(refused.length)} مورد قبول نشد:</b> {refused[0].refused} </>}</span><AppButton type="button" variant="soft" disabled={sending} onClick={() => void send()}>{sending ? "در حال ارسال…" : "الان بفرست"}</AppButton></div>;
}
