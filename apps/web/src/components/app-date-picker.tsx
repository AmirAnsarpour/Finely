"use client";

import { useId, useState } from "react";
import { Calendar } from "react-multi-date-picker";
import gregorian from "react-date-object/calendars/gregorian";
import persian from "react-date-object/calendars/persian";
import gregorianFa from "react-date-object/locales/gregorian_fa";
import persianFa from "react-date-object/locales/persian_fa";
import { useCurrency } from "@/components/currency-provider";
import { AppButton } from "@/components/ui-controls";
import { toIso } from "@/lib/dates";

/** The calendar opens inside the form: a floating one is cut off by the edge of the dialog. */
export function DateField({ label, value, onChange, wide, optional }: { label: string; value: string; onChange: (value: string) => void; wide?: boolean; optional?: boolean }) {
  const { calendar, week, formatDate } = useCurrency(); const jalali = calendar === "jalali";
  const [open, setOpen] = useState(false); const id = useId();
  // Persian locales count the week from Saturday; the setting counts from Sunday.
  const weekStart = jalali ? (week + 1) % 7 : week;
  return <>
    <div className={`field${wide ? " field--wide" : ""}`}>
      <span id={`${id}-label`}>{label}</span>
      <button type="button" id={`${id}-value`} className="input date-button" aria-labelledby={`${id}-label ${id}-value`} aria-expanded={open} onClick={() => setOpen(!open)}>{value ? formatDate(value) : "انتخاب کن"}</button>
    </div>
    {open && <div className="calendar field--wide">
      <Calendar value={value ? new Date(`${value}T00:00:00`) : null} onChange={(date) => { if (date) { onChange(toIso(date.toDate())); setOpen(false); } }} calendar={jalali ? persian : gregorian} locale={jalali ? persianFa : gregorianFa} weekStartDayIndex={weekStart} />
      {optional && value && <AppButton type="button" variant="ghost" onClick={() => { onChange(""); setOpen(false); }}>بدون تاریخ</AppButton>}
    </div>}
  </>;
}
