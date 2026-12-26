"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

const labels: Record<string, string> = { IRT: "تومان", IRR: "ریال", USD: "دلار", EUR: "یورو" };
type CurrencyValue = {
  code: string; label: string; calendar: "jalali" | "gregorian"; weekStartDay: number;
  format: (amount: number) => string; formatCompact: (amount: number) => string;
  toStorage: (amount: number) => number; formatDate: (date: string) => string;
};
const number = new Intl.NumberFormat("fa-IR");
const fallback: CurrencyValue = { code: "IRT", label: labels.IRT, calendar: "jalali", weekStartDay: 6, format: (amount) => number.format(amount / 10), formatCompact: (amount) => number.format(amount / 10), toStorage: (amount) => amount * 10, formatDate: (date) => date };
const CurrencyContext = createContext<CurrencyValue>(fallback);

export function CurrencyProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<{ code: string; calendar: "jalali" | "gregorian"; week: number }>({ code: "IRT", calendar: "jalali", week: 6 });
  useEffect(() => {
    const supabase = createClient();
    const load = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase.from("user_settings").select("currency_code,calendar_type,week_start_day").eq("user_id", user.id).maybeSingle();
      if (data) setSettings({ code: data.currency_code ?? "IRT", calendar: data.calendar_type === "gregorian" ? "gregorian" : "jalali", week: data.week_start_day ?? 6 });
    };
    void load();
    const update = (event: Event) => {
      const detail = (event as CustomEvent<{ currency: string; calendar: string; week: number }>).detail;
      if (detail?.currency) setSettings({ code: detail.currency, calendar: detail.calendar === "gregorian" ? "gregorian" : "jalali", week: detail.week ?? 6 });
    };
    window.addEventListener("finely:settings-updated", update);
    return () => window.removeEventListener("finely:settings-updated", update);
  }, []);
  const value = useMemo<CurrencyValue>(() => {
    const divisor = settings.code === "IRT" ? 10 : 1;
    const formatter = new Intl.NumberFormat("fa-IR");
    const short = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 1 });
    const display = (amount: number) => amount / divisor;
    const formatCompact = (amount: number) => {
      const visible = display(amount); const abs = Math.abs(visible);
      if (abs >= 1_000_000_000) return `${short.format(visible / 1_000_000_000)} میلیارد`;
      if (abs >= 1_000_000) return `${short.format(visible / 1_000_000)} میلیون`;
      if (abs >= 1_000) return `${short.format(visible / 1_000)} هزار`;
      return formatter.format(visible);
    };
    const formatDate = (date: string) => new Intl.DateTimeFormat(settings.calendar === "jalali" ? "fa-IR-u-ca-persian" : "fa-IR-u-ca-gregory", { day: "numeric", month: "long", year: "numeric" }).format(new Date(`${date}T00:00:00`));
    return { code: settings.code, label: labels[settings.code] ?? labels.IRT, calendar: settings.calendar, weekStartDay: settings.week, format: (amount) => formatter.format(display(amount)), formatCompact, toStorage: (amount) => amount * divisor, formatDate };
  }, [settings]);
  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

export const useCurrency = () => useContext(CurrencyContext);
