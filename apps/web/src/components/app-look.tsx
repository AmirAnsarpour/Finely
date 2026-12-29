"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { askApp, inApp } from "@/lib/native";
import { watchTheme } from "@/lib/theme";

const hex = (color: string) => `#${(color.match(/\d+/g) ?? []).slice(0, 3).map((part) => Number(part).toString(16).padStart(2, "0")).join("")}`;
/** What a browser says about a field that is not right, in our own words: a phone set to English would say it in English. */
const wrong = (field: HTMLInputElement) => {
  const { valueMissing, typeMismatch, tooShort } = field.validity;
  if (valueMissing) return field.type === "checkbox" ? "اول این را تیک بزن." : "این را خالی نگذار."; if (typeMismatch && field.type === "email") return "ایمیل را کامل بنویس.";
  return tooShort ? `دست‌کم ${field.minLength.toLocaleString("fa-IR")} نویسه بنویس.` : "";
};
/** Inside the Android app: the strips behind the clock and the gesture line take the colours of the page, whatever theme the phone itself has. */
export function AppLook() {
  const path = usePathname();
  useEffect(() => {
    // The browser asks again at every press of the button, so our words are taken back before each one. Left there, they would keep a corrected form from being sent.
    const forget = (event: Event) => { const form = (event.target as Element).closest<HTMLFormElement>("form"); for (const field of form?.elements ?? []) (field as HTMLInputElement).setCustomValidity?.(""); };
    const say = (event: Event) => { const field = event.target as HTMLInputElement; const words = wrong(field); if (words) field.setCustomValidity(words); };
    document.addEventListener("invalid", say, true); document.addEventListener("click", forget, true); document.addEventListener("input", forget, true);
    return () => { document.removeEventListener("invalid", say, true); document.removeEventListener("click", forget, true); document.removeEventListener("input", forget, true); };
  }, []);
  useEffect(() => {
    if (!inApp()) return;
    const tell = () => {
      const page = hex(getComputedStyle(document.body).backgroundColor); const bar = document.querySelector(".tabbar"); const card = document.createElement("i"); card.style.color = "var(--card)"; document.body.append(card); const under = bar ? hex(getComputedStyle(card).color) : page; card.remove();
      void askApp("look", { top: page, bottom: under });
    };
    tell(); const later = setTimeout(tell, 600); const system = matchMedia("(prefers-color-scheme: dark)"); system.addEventListener("change", tell); const stop = watchTheme(tell);
    return () => { clearTimeout(later); system.removeEventListener("change", tell); stop(); };
  }, [path]);
  return null;
}
