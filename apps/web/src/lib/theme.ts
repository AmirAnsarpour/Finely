export type Theme = "light" | "dark" | "system";
const key = "finely.theme";

export function applyTheme(theme: string) {
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
  try { localStorage.setItem(key, theme); } catch { /* storage unavailable */ }
}
/** Runs before first paint so a stored theme never flashes. */
export const themeScript = `try{var t=localStorage.getItem("${key}");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;
