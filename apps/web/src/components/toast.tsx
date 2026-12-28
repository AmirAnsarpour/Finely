"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { AppButton } from "@/components/ui-controls";
import { errorMessage } from "@/lib/errors";
import type { Toast } from "@/lib/undo";

type Shown = Toast & { id: number; error?: string };
const STAY = 8000;

/** Shows what just happened, with a way back. One message at a time: the newest is the one a person wants to undo. */
export function Toasts() {
  const [toast, setToast] = useState<Shown | null>(null);
  useEffect(() => {
    let id = 0; const show = (event: Event) => setToast({ ...(event as CustomEvent<Toast>).detail, id: ++id });
    window.addEventListener("finely:toast", show); return () => window.removeEventListener("finely:toast", show);
  }, []);
  return toast && <ToastBox key={toast.id} toast={toast} onClose={() => setToast((old) => old?.id === toast.id ? null : old)} />;
}

function ToastBox({ toast, onClose }: { toast: Shown; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null); const [held, setHeld] = useState(false); const [busy, setBusy] = useState(false); const [text, setText] = useState(toast.text); const [failed, setFailed] = useState(false);
  // A popover is drawn above everything else that is on the page at that moment.
  useEffect(() => { box.current!.showPopover(); }, []);
  useEffect(() => { if (held || busy) return; const timer = setTimeout(onClose, STAY); return () => clearTimeout(timer); }, [held, busy, onClose, text]);
  async function undo() {
    setBusy(true); setFailed(false);
    try { await toast.undo!(); onClose(); } catch (reason) { setText(errorMessage(reason)); setFailed(true); setBusy(false); }
  }
  return <div ref={box} popover="manual" className="toast" role="status" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}>
    <span>{text}</span>{toast.undo && <AppButton type="button" variant="ghost" icon="undo" disabled={busy} onClick={() => void undo()}>{busy ? "در حال برگرداندن…" : failed ? "دوباره" : "برگردان"}</AppButton>}
    <button type="button" className="icon-button" aria-label="بستن پیام" onClick={onClose}><Icon name="close" size={16} /></button>
  </div>;
}
