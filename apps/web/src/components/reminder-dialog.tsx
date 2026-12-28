"use client";

import { useState } from "react";
import { useCurrency } from "@/components/currency-provider";
import { Dialog } from "@/components/panel";
import { AppButton, AppSelect, Field } from "@/components/ui-controls";
import { saveFile } from "@/lib/csv";
import { useAction, useQuery } from "@/lib/hooks";
import type { Installment } from "@/lib/plans";
import { calendarFile, canNotify, canPush, loadReminder, turnOff, turnOn } from "@/lib/reminders";

const WHEN = [{ value: "0", label: "همان روز" }, { value: "1", label: "یک روز قبل" }, { value: "3", label: "سه روز قبل" }, { value: "7", label: "یک هفته قبل" }];

export function ReminderDialog({ items, onClose }: { items: Installment[]; onClose: () => void }) {
  const { price } = useCurrency(); const { data: saved, reload } = useQuery(loadReminder); const { busy, error, run } = useAction(); const [picked, setPicked] = useState<string | null>(null);
  const days = Number(picked ?? saved?.days ?? 3);
  return <Dialog title="یادآور قسط" onClose={onClose}><div className="form">
    <Field label="از کی خبر بدهیم؟" wide><AppSelect value={String(days)} onValueChange={setPicked} options={WHEN} /></Field>
    <section className="option field--wide"><h3>تقویم گوشی</h3><p className="hint">سررسیدهای مانده با زنگ ساعت ۹ صبح وارد تقویمت می‌شوند و بدون باز بودن سایت هم زنگ می‌زنند. اگر قسط‌ها عوض شدند، فایل تازه بگیر.</p>
      <AppButton type="button" icon="calendar" onClick={() => saveFile("finely-installments.ics", calendarFile(items, days, price), "text/calendar;charset=utf-8")}>گرفتن فایل تقویم</AppButton></section>
    <section className="option field--wide"><h3>اعلان مرورگر {saved && <i className="chip">روشن</i>}</h3><p className="hint">{!canNotify() ? "این مرورگر اعلان ندارد. روی آیفون اول سایت را به صفحهٔ اصلی اضافه کن و از همان‌جا بازش کن." : saved?.push || (!saved && canPush()) ? "هر روز حدود ۹ صبح، حتی وقتی سایت بسته است. قسط، طلب و بدهی تاریخ‌دار و تکرارشونده‌هایی را که تأییدت را می‌خواهند خبر می‌دهد." : "روزی یک بار، وقتی Finely در این دستگاه باز است یا بازش می‌کنی."}</p>
      {error && <p className="message is-error" role="alert">{error}</p>}
      {canNotify() && <div className="option__actions">{(!saved || saved.days !== days) && <AppButton type="button" variant="soft" icon="bell" disabled={busy} onClick={() => void run(async () => { await turnOn(days, price); reload(); })}>{saved ? "ذخیرهٔ زمان تازه" : "روشن کن"}</AppButton>}{saved && <AppButton type="button" variant="ghost" disabled={busy} onClick={() => void run(async () => { await turnOff(); reload(); })}>خاموش کن</AppButton>}</div>}
    </section>
  </div></Dialog>;
}
