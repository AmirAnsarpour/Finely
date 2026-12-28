"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BrandMark } from "@/components/brand-logo";
import { Icon } from "@/components/icons";
import { AppButton } from "@/components/ui-controls";
import { isPhone } from "@/lib/hooks";
import { signOutHere } from "@/lib/leave";
import { askSensor, checkPin, digitsOf, unlock, useLock, useLocked, waitLeft, watchAbsence } from "@/lib/lock";
import { useOutbox } from "@/lib/outbox";

const fa = new Intl.NumberFormat("fa-IR", { useGrouping: false });
/** Keeps the app closed on this device until the PIN, a fingerprint or a face opens it. */
export function AppLock() {
  const locked = useLocked(); useEffect(watchAbsence, []);
  return locked ? createPortal(<LockScreen />, document.body) : null;
}

function LockScreen() {
  const lock = useLock(); const box = useRef<HTMLDialogElement>(null); const [pin, setPin] = useState(""); const [message, setMessage] = useState(""); const [wrong, setWrong] = useState(0); const [checking, setChecking] = useState(false); const [wait, setWait] = useState(waitLeft); const [forgot, setForgot] = useState(false); const waiting = useOutbox().length;
  // A dialog, because it has to lie above any dialog that was open and make it unreachable. Browsers let a second Escape close it, so it opens again.
  useEffect(() => { const dialog = box.current!; const show = () => { if (dialog.isConnected && !dialog.open) { dialog.showModal(); if (isPhone()) dialog.focus(); } }; show(); dialog.addEventListener("close", show); return () => { dialog.removeEventListener("close", show); dialog.close(); }; }, []);
  useEffect(() => { if (!wait) return; const timer = setTimeout(() => setWait(waitLeft()), Math.min(1000, wait)); return () => clearTimeout(timer); }, [wait]);
  const sensor = async () => { if (await askSensor()) unlock(); };
  const ask = useEffectEvent(() => { if (lock?.passkey && document.visibilityState === "visible") void sensor(); });
  // Some browsers want a touch first and refuse; then the button is there.
  useEffect(() => { ask(); document.addEventListener("visibilitychange", ask); return () => document.removeEventListener("visibilitychange", ask); }, []);
  async function press(digit: string) {
    if (checking || wait || !lock || pin.length >= lock.size) return; const next = pin + digit; setPin(next); setMessage(""); if (next.length < lock.size) return;
    setChecking(true); const good = await checkPin(next); setChecking(false); if (good) return unlock();
    setPin(""); setWrong((count) => count + 1); setWait(waitLeft()); setMessage("رمز درست نیست."); navigator.vibrate?.(80);
  }
  const typed = useEffectEvent((event: KeyboardEvent) => { if (forgot || event.ctrlKey || event.metaKey || event.altKey) return; const digit = digitsOf(event.key); if (event.key.length === 1 && digit) { event.preventDefault(); void press(digit); } else if (event.key === "Backspace") setPin((old) => old.slice(0, -1)); });
  useEffect(() => { window.addEventListener("keydown", typed); return () => window.removeEventListener("keydown", typed); }, []);
  const seconds = Math.ceil(wait / 1000);
  return <dialog ref={box} tabIndex={-1} className="lock" aria-label="Finely قفل است" onCancel={(event) => event.preventDefault()}><div className="lock__panel">
    <BrandMark size={58} /><h1>Finely قفل است</h1>
    {forgot ? <><p>برای باز کردن بدون رمز، باید از حساب خارج شوی و دوباره با ایمیل و رمز عبورت وارد شوی. داده‌هایت روی سرور می‌ماند و قفل این دستگاه پاک می‌شود.</p>{waiting > 0 && <p className="message is-warning">{fa.format(waiting)} مورد هنوز فرستاده نشده و با خروج پاک می‌شود. اگر می‌توانی اول به اینترنت وصل شو.</p>}<div className="lock__choice"><AppButton variant="soft" onClick={() => setForgot(false)}>برگرد</AppButton><AppButton onClick={() => void signOutHere()}>خروج از حساب</AppButton></div></> : <>
      <p role="status">{wait > 0 ? `چند بار اشتباه شد. ${seconds > 90 ? `${fa.format(Math.ceil(seconds / 60))} دقیقه` : `${fa.format(seconds)} ثانیه`} دیگر دوباره بزن.` : message || "رمزت را بزن"}</p>
      <div className={`lock__dots${wrong ? " is-wrong" : ""}`} key={wrong} role="img" aria-label={`${fa.format(pin.length)} از ${fa.format(lock?.size ?? 4)} رقم`}>{Array.from({ length: lock?.size ?? 4 }, (_, index) => <i key={index} className={index < pin.length ? "is-full" : undefined} />)}</div>
      <div className="lock__keys" dir="ltr">{["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => <button type="button" key={digit} disabled={wait > 0} onClick={() => void press(digit)}>{fa.format(Number(digit))}</button>)}
        {lock?.passkey ? <button type="button" className="is-quiet" aria-label="باز کردن با اثر انگشت یا چهره" onClick={() => void sensor()}><Icon name="finger" size={28} /></button> : <span />}
        <button type="button" disabled={wait > 0} onClick={() => void press("0")}>{fa.format(0)}</button><button type="button" className="is-quiet" aria-label="پاک کردن" onClick={() => setPin((old) => old.slice(0, -1))}><Icon name="erase" size={26} /></button></div>
      <button type="button" className="text-link" onClick={() => setForgot(true)}>رمز را یادم نیست</button></>}
  </div></dialog>;
}
