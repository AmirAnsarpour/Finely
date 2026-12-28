"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { askApp, inApp } from "@/lib/native";
import { watchTheme } from "@/lib/theme";

const hex = (color: string) => `#${(color.match(/\d+/g) ?? []).slice(0, 3).map((part) => Number(part).toString(16).padStart(2, "0")).join("")}`;
/** Inside the Android app: the strips behind the clock and the gesture line take the colours of the page, whatever theme the phone itself has. */
export function AppLook() {
  const path = usePathname();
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
