"use client";

import { FormEvent, useEffect, useState } from "react";
import { Card, Dialog } from "@/components/panel";
import { AppButton, AppInput, AppSelect, Field } from "@/components/ui-controls";
import { UserError } from "@/lib/errors";
import { useAction } from "@/lib/hooks";
import { addSensor, canLock, checkPin, digitsOf, dropSensor, hasSensor, lockNow, removeLock, setAfter, setPin, useLock, waitLeft } from "@/lib/lock";

const DELAYS = [{ value: "0", label: "همان لحظه" }, { value: "60", label: "بعد از ۱ دقیقه" }, { value: "300", label: "بعد از ۵ دقیقه" }, { value: "3600", label: "بعد از ۱ ساعت" }];
export function LockCard() {
  const lock = useLock(); const { busy, error, run } = useAction(); const [dialog, setDialog] = useState<"set" | "off" | null>(null); const [sensor, setSensor] = useState(false);
  useEffect(() => { let live = true; void hasSensor().then((has) => { if (live) setSensor(has); }); return () => { live = false; }; }, []);
  return <Card title="قفل این دستگاه" fold="lock">
    <p className="hint">وقتی گوشی باز دست کسی می‌افتد، Finely بسته می‌ماند. این قفل فقط روی همین دستگاه است و جای ورود به حساب را نمی‌گیرد؛ اگر رمزش یادت برود، از حساب خارج می‌شوی و دوباره وارد می‌شوی.</p>
    {error && <p className="message is-error" role="alert">{error}</p>}
    {lock && <div className="form"><Field label="وقتی از Finely بیرون رفتی، قفل شود" wide><AppSelect value={String(lock.after)} onValueChange={(value) => setAfter(Number(value))} options={DELAYS} /></Field>
      {(sensor || lock.passkey) && <label className="check field--wide"><input type="checkbox" checked={Boolean(lock.passkey)} disabled={busy} onChange={() => lock.passkey ? dropSensor() : void run(addSensor)} />باز شدن با اثر انگشت یا چهره</label>}</div>}
    <div className="backup__actions">{lock ? <><AppButton type="button" variant="soft" icon="lock" onClick={lockNow}>الان قفل کن</AppButton><AppButton type="button" variant="ghost" onClick={() => setDialog("set")}>تغییر رمز قفل</AppButton><AppButton type="button" variant="ghost" onClick={() => setDialog("off")}>برداشتن قفل</AppButton></> : <AppButton type="button" icon="lock" onClick={() => { if (canLock()) setDialog("set"); else void run(async () => { throw new UserError("قفل فقط وقتی کار می‌کند که سایت با https باز شده باشد."); }); }}>گذاشتن قفل</AppButton>}</div>
    {dialog && <PinDialog off={dialog === "off"} onClose={() => setDialog(null)} />}
  </Card>;
}

function PinDialog({ off, onClose }: { off: boolean; onClose: () => void }) {
  const lock = useLock(); const { busy, error, run, clear } = useAction(); const [old, setOld] = useState(""); const [pin, setText] = useState(""); const [again, setAgain] = useState(""); const [had] = useState(Boolean(lock));
  function submit(event: FormEvent) {
    event.preventDefault(); void run(async () => {
      if (!off && digitsOf(pin) !== digitsOf(again)) throw new UserError("تکرار رمز یکی نیست.");
      if (had && !await checkPin(old)) throw new UserError(waitLeft() ? "چند بار اشتباه شد. کمی بعد دوباره امتحان کن." : "رمز فعلی قفل درست نیست.");
      if (off) removeLock(); else await setPin(pin, lock?.after ?? 60); onClose();
    });
  }
  // A code, and hidden only once something is in it: two empty hidden fields make an iPhone offer a strong password in place of a few digits.
  const field = (label: string, value: string, change: (text: string) => void, focus = false) => <Field label={label} wide={focus && had}><AppInput type="text" className="input--secret" inputMode="numeric" autoComplete="one-time-code" placeholder=" " dir="ltr" maxLength={8} required autoFocus={focus} value={value} onChange={(event) => { clear(); change(event.target.value); }} /></Field>;
  return <Dialog title={off ? "برداشتن قفل" : had ? "تغییر رمز قفل" : "گذاشتن قفل"} onClose={onClose}><form className="form" onSubmit={submit}>
    {had && field("رمز فعلی قفل", old, setOld, true)}
    {!off && <>{field(had ? "رمز تازه (۴ تا ۸ رقم)" : "رمز (۴ تا ۸ رقم)", pin, setText, !had)}{field("تکرار رمز", again, setAgain)}</>}
    {error && <p className="message is-error" role="alert">{error}</p>}
    <footer className="form__footer"><AppButton disabled={busy}>{off ? "قفل را بردار" : "ذخیره"}</AppButton></footer>
  </form></Dialog>;
}
