"use client";
/* eslint-disable react-hooks/exhaustive-deps */
import { useEffect, useId, useRef } from "react";
import DatePicker, { type DatePickerRef } from "react-multi-date-picker";
import persian from "react-date-object/calendars/persian";
import persianFa from "react-date-object/locales/persian_fa";
import { useCurrency } from "@/components/currency-provider";

export function AppDatePicker({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { calendar, weekStartDay } = useCurrency();
  const pickerId = useId(); const pickerRef = useRef<DatePickerRef>(null);
  useEffect(() => { const close = (event: Event) => { if ((event as CustomEvent<string>).detail !== pickerId) pickerRef.current?.closeCalendar(); }; window.addEventListener("finely:control-open", close); return () => window.removeEventListener("finely:control-open", close); }, [pickerId]);
  const jalali = calendar === "jalali";
  const weekStartDayIndex = jalali ? ({ 6: 0, 0: 1, 1: 2 }[weekStartDay] ?? 0) : weekStartDay;
  return <DatePicker ref={pickerRef} editable={false} value={value ? new Date(value + "T00:00:00") : undefined} onOpen={() => { window.dispatchEvent(new CustomEvent("finely:control-open", { detail: pickerId })); }} onChange={(v) => { const d = v?.toDate(); onChange(d ? [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-") : ""); }} calendar={jalali ? persian : undefined} locale={jalali ? persianFa : undefined} weekStartDayIndex={weekStartDayIndex} format="YYYY/MM/DD" calendarPosition="bottom-right" inputClass="finely-date-input" />;
}
