"use client";

import { Icon } from "@/components/icons";
import { togglePrivate, usePrivate } from "@/lib/privacy";

export function PrivacyToggle({ className = "" }: { className?: string }) {
  const hidden = usePrivate(); const label = hidden ? "نشان دادن مبلغ‌ها" : "پنهان کردن مبلغ‌ها";
  return <button type="button" className={`icon-button eye-toggle ${className}`.trim()} aria-label={label} title={label} aria-pressed={hidden} onClick={togglePrivate}><Icon name={hidden ? "eyeOff" : "eye"} size={19} /></button>;
}
