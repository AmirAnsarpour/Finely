"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { dataChanged } from "@/lib/changes";
import { errorMessage } from "@/lib/errors";

export { dataChanged };

// The last answer of each loader, so going back to a page shows it at once instead of flashing a skeleton. Signing out reloads the page and empties it.
const lastAnswers = new WeakMap<() => Promise<unknown>, unknown>();
/** `load` must keep its identity between renders. Old data stays on screen while the same loader runs again; with `keep`, also while a different one runs. */
export function useQuery<T>(load: () => Promise<T>, { keep = false } = {}) {
  const [state, setState] = useState<{ load: () => Promise<T>; data?: T; error?: string }>(() => ({ load, data: lastAnswers.get(load) as T | undefined }));
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let live = true;
    load().then((data) => { if (live) { lastAnswers.set(load, data); setState({ load, data }); } }, (error) => { if (live) setState((old) => ({ load, data: old.load === load || keep ? old.data : undefined, error: errorMessage(error) })); });
    return () => { live = false; };
  }, [load, version, keep]);
  useEffect(() => { const refresh = () => setVersion((value) => value + 1); window.addEventListener("finely:changed", refresh); return () => window.removeEventListener("finely:changed", refresh); }, []);
  const current = state.load === load; const data = current || keep ? state.data : lastAnswers.get(load) as T | undefined;
  return { data, error: current ? state.error : undefined, stale: !current, reload: dataChanged };
}

const PHONE = "(max-width: 620px)";
export const isPhone = () => matchMedia(PHONE).matches;
const watchPhone = (tell: () => void) => { const query = matchMedia(PHONE); query.addEventListener("change", tell); return () => query.removeEventListener("change", tell); };
/** The same width as the phone part of globals.css. For what a phone gets in another order or another form; everything else stays in the styles. */
export const usePhone = () => useSyncExternalStore(watchPhone, isPhone, () => false);

/** The value once it has been left alone for a moment. */
export function useSettled<T>(value: T, wait = 250) {
  const [settled, setSettled] = useState(value);
  useEffect(() => { const timer = setTimeout(() => setSettled(value), wait); return () => clearTimeout(timer); }, [value, wait]);
  return settled;
}

export function useAction() {
  const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  async function run(task: () => Promise<void>) {
    setBusy(true); setError("");
    try { await task(); } catch (reason) { setError(errorMessage(reason)); } finally { setBusy(false); }
  }
  const clear = () => setError("");
  return { busy, error, run, clear };
}

/** State that survives moving between pages, until the tab is closed. Only for components that mount in the browser. */
export function useSessionState<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => { try { const saved = sessionStorage.getItem(`finely.${key}`); return saved ? { ...initial, ...JSON.parse(saved) } : initial; } catch { return initial; } });
  useEffect(() => { try { sessionStorage.setItem(`finely.${key}`, JSON.stringify(value)); } catch { /* storage unavailable */ } }, [key, value]);
  return [value, setValue] as const;
}

/** Runs from zero to the value on first sight, then from the old value to each new one. */
export function useCountUp(value: number) {
  const [shown, setShown] = useState(0); const from = useRef(0);
  useEffect(() => {
    const start = from.current; const still = matchMedia("(prefers-reduced-motion: reduce)").matches || document.hidden; let begin = 0; let frame = 0;
    const step = (time: number) => {
      begin ||= time; const part = still ? 1 : Math.min(1, (time - begin) / 800);
      from.current = part === 1 ? value : Math.round(start + (value - start) * (1 - (1 - part) ** 4)); setShown(from.current);
      if (part < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return shown;
}

/** Shows `menu` as a popover next to `anchor`: on top of dialogs and never cut off by them. On a phone the styles put it at the bottom of the screen instead. It follows the anchor, because closing a phone keyboard moves everything. */
export function usePopover(open: boolean, anchor: RefObject<HTMLElement | null>, menu: RefObject<HTMLElement | null>, onClose: () => void, matchWidth = false) {
  const close = useEffectEvent(onClose);
  useLayoutEffect(() => {
    const target = anchor.current; const panel = menu.current; if (!open || !target || !panel) return;
    const place = () => {
      if (isPhone()) return panel.removeAttribute("style");
      const box = target.getBoundingClientRect(); const width = document.documentElement.clientWidth; const below = innerHeight - box.bottom - 16; const above = box.top - 16;
      if (matchWidth) Object.assign(panel.style, { minWidth: `${box.width}px` }); const height = panel.offsetHeight;
      const top = height <= below ? box.bottom + 6 : height <= above ? box.top - 6 - height : innerHeight - height - 10;
      Object.assign(panel.style, { top: `${Math.max(10, top)}px`, right: `${Math.max(10, Math.min(width - box.right, width - panel.offsetWidth - 10))}px` });
    };
    const scroll = (event: Event) => { if (!(event.target instanceof Node && panel.contains(event.target))) place(); };
    const outside = (event: PointerEvent) => { const at = event.target as Node; if (panel.contains(at) || !isPhone() && target.contains(at)) return; close();
      // The page behind is dimmed, so this tap only closes the list and presses nothing there.
      if (isPhone()) { const swallow = (click: Event) => { click.preventDefault(); click.stopPropagation(); }; window.addEventListener("click", swallow, { capture: true, once: true }); setTimeout(() => window.removeEventListener("click", swallow, true), 500); }
    };
    // Taken before the dialog hears it, so Escape closes only the popover.
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(); } };
    panel.showPopover(); place();
    // The calendar draws itself a moment later, and some months have a sixth row.
    const size = new ResizeObserver(place); size.observe(panel);
    window.addEventListener("scroll", scroll, true); window.addEventListener("resize", place); window.addEventListener("pointerdown", outside, true); window.addEventListener("keydown", escape, true);
    return () => { size.disconnect(); window.removeEventListener("scroll", scroll, true); window.removeEventListener("resize", place); window.removeEventListener("pointerdown", outside, true); window.removeEventListener("keydown", escape, true); };
  }, [open, anchor, menu, matchWidth]);
}
