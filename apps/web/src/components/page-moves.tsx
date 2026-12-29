"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";

const root = () => document.documentElement;
/** Going from one page to another: the old one fades away over the new one, while the menu and the bottom bar stay where they are. Browsers without view transitions just change the page. */
export function PageMoves() {
  const path = usePathname(); const router = useRouter(); const arrived = useRef<(() => void) | null>(null);
  useLayoutEffect(() => { arrived.current?.(); arrived.current = null; }, [path]);
  useEffect(() => {
    let turn = 0;
    const press = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const link = (event.target as Element).closest?.("a"); if (!link || link.target || link.hasAttribute("download")) return;
      const to = new URL(link.href); if (to.origin !== location.origin || !/^\/app(\/|$)/.test(to.pathname) || to.pathname === location.pathname) return;
      // Next's own link sees that this click is taken, but its onClick still runs.
      event.preventDefault(); const mine = ++turn; root().toggleAttribute("data-moving", true); root().toggleAttribute("data-moved", true);
      // Pages that were open before are only hidden, and would play this once more.
      for (const part of document.querySelectorAll("[data-arrived]")) part.removeAttribute("data-arrived");
      // The screen stands still until this is done, so a page that is slow to come is not waited for.
      const move = document.startViewTransition(() => new Promise<void>((resolve) => { arrived.current = resolve; setTimeout(resolve, 400); router.push(to.pathname + to.search + to.hash); }));
      // A little later: Safari still draws one frame of the old page after it says it is finished, and without our styles that frame is a flash.
      const done = () => setTimeout(() => { if (mine === turn) root().removeAttribute("data-moving"); }, 120); move.ready.catch(() => {}); void move.finished.then(done, done);
    };
    window.addEventListener("click", press, true); return () => window.removeEventListener("click", press, true);
  }, [router]);
  return null;
}
