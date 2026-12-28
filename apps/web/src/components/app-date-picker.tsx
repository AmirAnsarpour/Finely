"use client";

import { useId, useRef, useState } from "react";
import { Calendar } from "react-multi-date-picker";
import gregorian from "react-date-object/calendars/gregorian";
import persian from "react-date-object/calendars/persian";
import gregorianFa from "react-date-object/locales/gregorian_fa";
import persianFa from "react-date-object/locales/persian_fa";
import { useCurrency } from "@/components/currency-provider";
import { AppButton } from "@/components/ui-controls";
import { Icon } from "@/components/icons";
import { toIso, today } from "@/lib/dates";
import { usePopover } from "@/lib/hooks";

/** The calendar floats over the form as a popover, so opening it moves nothing. */
export function DateField({ label, value, onChange, wide, optional }: { label: string; value: string; onChange: (value: string) => void; wide?: boolean; optional?: boolean }) {
  const { calendar, week, formatDate } = useCurrency(); const jalali = calendar === "jalali";
  const [open, setOpen] = useState(false); const id = useId(); const button = useRef<HTMLButtonElement>(null); const panel = useRef<HTMLDivElement>(null);
  usePopover(open, button, panel, () => setOpen(false));
  // Persian locales count the week from Saturday; the setting counts from Sunday.
  const weekStart = jalali ? (week + 1) % 7 : week;
  return <div className={`field${wide ? " field--wide" : ""}`}>
    <span id={`${id}-label`}>{label}</span>
    <button ref={button} type="button" id={`${id}-value`} className="input date-button" aria-labelledby={`${id}-label ${id}-value`} aria-expanded={open} onClick={() => setOpen(!open)}>{value ? formatDate(value) : "انتخاب کن"}<Icon name="calendar" size={16} /></button>
    {open && <div ref={panel} popover="manual" role="dialog" aria-label={label} className="calendar">
      <Calendar value={value ? new Date(`${value}T00:00:00`) : null} onChange={(date) => { if (date) { onChange(toIso(date.toDate())); setOpen(false); } }} calendar={jalali ? persian : gregorian} locale={jalali ? persianFa : gregorianFa} weekStartDayIndex={weekStart} monthYearSeparator=" " />
      <div className="calendar__actions"><AppButton type="button" variant="ghost" onClick={() => { onChange(today()); setOpen(false); }}>امروز</AppButton>{optional && value && <AppButton type="button" variant="ghost" onClick={() => { onChange(""); setOpen(false); }}>بدون تاریخ</AppButton>}</div>
    </div>}
  </div>;
}
