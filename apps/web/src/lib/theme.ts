import { lockScript } from "@/lib/lock-key";
import { PRIVATE_KEY } from "@/lib/privacy-key";

type Theme = "light" | "dark" | "system";
/** "Black" is saved as dark, plus a flag on this device: it is a choice about this screen. */
export type ThemeChoice = Theme | "black";
const key = "finely.theme"; const blackKey = "finely.black";
const root = () => document.documentElement;
const store = (name: string, value: string | null) => { try { if (value === null) localStorage.removeItem(name); else localStorage.setItem(name, value); } catch { /* storage unavailable */ } };

export function applyTheme(theme: string) {
  if (theme === "light" || theme === "dark") root().dataset.theme = theme; else delete root().dataset.theme;
  store(key, theme); window.dispatchEvent(new Event("finely:theme"));
}
export const currentTheme = (): ThemeChoice => { const theme = root().dataset.theme; return theme === "dark" ? root().hasAttribute("data-black") ? "black" : "dark" : theme === "light" ? "light" : "system"; };
export function watchTheme(changed: () => void) { window.addEventListener("finely:theme", changed); return () => window.removeEventListener("finely:theme", changed); }
/** What the moon button goes to: black for someone who chose black before switching to light. */
export const darkChoice = (): ThemeChoice => root().hasAttribute("data-black") ? "black" : "dark";

let turn = 0;
/** Changes every colour in one step and fades the whole page once. Without `data-switching` each button and field would run its own fade and trail behind the background. */
export function switchTheme(choice: ThemeChoice) {
  const mine = ++turn; root().toggleAttribute("data-switching", true);
  const apply = () => {
    if (mine !== turn) return; // a newer choice is on its way
    if (choice !== "light") { root().toggleAttribute("data-black", choice === "black"); store(blackKey, choice === "black" ? "1" : null); } // light keeps the flag for the way back
    applyTheme(choice === "black" ? "dark" : choice);
  };
  const done = () => { if (mine === turn) root().removeAttribute("data-switching"); };
  if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const fade = document.startViewTransition(apply); fade.ready.catch(() => {}); // rejects when the next choice cuts it short
    void fade.finished.then(done, done);
  } else { apply(); requestAnimationFrame(() => requestAnimationFrame(done)); }
  return saveTheme(choice === "black" ? "dark" : choice);
}
// Loaded on demand to keep the landing page light.
const saveTheme = async (theme: Theme) => (await import("@/lib/settings")).saveSettings({ theme });

/** Runs before first paint so neither a stored theme, hidden amounts nor a locked page ever flash. */
export const themeScript = `try{${lockScript}}catch(e){}try{var t=localStorage.getItem("${key}");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t;if(localStorage.getItem("${blackKey}"))document.documentElement.setAttribute("data-black","");if(localStorage.getItem("${PRIVATE_KEY}"))document.documentElement.setAttribute("data-private","")}catch(e){}`;
