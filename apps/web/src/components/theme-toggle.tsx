"use client";

import { Icon } from "@/components/icons";
import { darkChoice, switchTheme } from "@/lib/theme";

/** Switches between light and dark. A signed-in user's choice is also saved to their settings. */
export function ThemeToggle({ className = "" }: { className?: string }) {
  function toggle() {
    const now = document.documentElement.dataset.theme ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    void switchTheme(now === "dark" ? "light" : darkChoice()).catch((error) => console.error("[finely]", error));
  }
  // Both icons are rendered and CSS shows the right one, so the server needs no knowledge of the theme.
  return <button type="button" className={`icon-button theme-toggle ${className}`.trim()} aria-label="تغییر تم روشن و تیره" title="تغییر تم روشن و تیره" onClick={toggle}><Icon name="moon" /><Icon name="sun" /></button>;
}
