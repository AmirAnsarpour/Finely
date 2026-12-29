"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { currentUserId } from "@/lib/finance";
import { fromStart, rememberCalendar } from "@/lib/start";
import { createClient } from "@/lib/supabase/client";
import { mask, usePrivate } from "@/lib/privacy";
import { formatDate, type Calendar } from "@/lib/dates";
import { rememberTab } from "@/lib/quick-tab";
import { applyTheme } from "@/lib/theme";

// Every stored amount is in rial. Only units with a fixed ratio to it are offered: a foreign currency would need a dated exchange rate.
const UNITS = { IRT: { label: "تومان", divisor: 10 }, IRR: { label: "ریال", divisor: 1 } };
export type CurrencyCode = keyof typeof UNITS;
export const CURRENCY_OPTIONS = [{ value: "IRT", label: "تومان" }, { value: "IRR", label: "ریال" }];
export const toCurrencyCode = (code: unknown): CurrencyCode => code === "IRR" ? "IRR" : "IRT";

export type Settings = { code: CurrencyCode; calendar: Calendar; week: number; /** Whether this person wants the AI helpers. */ ai: boolean };
const defaults: Settings = { code: "IRT", calendar: "jalali", week: 6, ai: true };
const whole = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 0 });
const short = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 1 });

function build(settings: Settings, update: (settings: Settings) => void, ready: boolean, hidden: boolean) {
  const { label, divisor } = UNITS[settings.code];
  const toInput = (stored: number) => String(Math.round(Math.abs(stored) / divisor));
  const format = (amount: number) => whole.format(amount / divisor);
  const formatCompact = (amount: number) => {
    const value = amount / divisor;
    for (const [size, name] of [[1e9, "میلیارد"], [1e6, "میلیون"], [1e3, "هزار"]] as const) if (Math.abs(value) >= size) return `${short.format(value / size)} ${name}`;
    return whole.format(value);
  };
  return {
    ...settings, label, update, ready, hidden,
    /** Masked while amounts are hidden, so whatever shows it needs the blur of `.money` or `.amount`. */
    format: hidden ? (amount: number) => mask(format(amount)) : format, formatCompact: hidden ? (amount: number) => mask(formatCompact(amount)) : formatCompact,
    /** For a screen reader. */
    spoken: hidden ? () => "پنهان" : (amount: number) => `${format(amount)} ${label}`,
    /** For what leaves the page, such as a notification or a file: never masked. */
    price: (amount: number) => `${format(amount)} ${label}`,
    formatDate: (date: string) => formatDate(date, settings.calendar),
    toInput,
    /** `original` keeps the stored rial exact when the field was not touched (15 rial shows as 2 toman). */
    toStorage: (input: string, original?: number) => original !== undefined && input === toInput(original) ? Math.abs(original) : Number(input) * divisor,
  };
}
const CurrencyContext = createContext(build(defaults, () => {}, false, false));

export function CurrencyProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState(defaults); const [ready, setReady] = useState(false);
  useEffect(() => {
    void (async () => {
      const data = await fromStart((shared) => shared.settings, async () => (await createClient().from("user_settings").select("currency_code,calendar_type,week_start_day,theme").eq("user_id", await currentUserId()).maybeSingle()).data);
      if (data) { rememberCalendar(data.calendar_type === "gregorian" ? "gregorian" : "jalali"); setSettings({ code: toCurrencyCode(data.currency_code), calendar: data.calendar_type === "gregorian" ? "gregorian" : "jalali", week: data.week_start_day ?? 6, ai: (data as { ai?: boolean }).ai ?? true }); rememberTab((data as { quick_tab?: string | null }).quick_tab); applyTheme(data.theme); }
    })().catch((error) => console.error("[finely]", error)).finally(() => setReady(true));
  }, []);
  const hidden = usePrivate(); const value = useMemo(() => build(settings, setSettings, ready, hidden), [settings, ready, hidden]);
  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

export const useCurrency = () => useContext(CurrencyContext);
