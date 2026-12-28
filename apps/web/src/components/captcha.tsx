"use client";

import { useEffect, useRef } from "react";
import { UserError } from "@/lib/errors";

type Turnstile = { render(box: HTMLElement, options: object): string; remove(id: string): void; reset(id: string): void };
declare global { interface Window { turnstile?: Turnstile } }
const key = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
export const captchaOn = Boolean(key);
let loading: Promise<Turnstile> | null = null;
const load = () => loading ??= new Promise<Turnstile>((resolve, reject) => {
  const script = document.createElement("script"); script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"; script.async = true;
  script.onload = () => resolve(window.turnstile!); script.onerror = () => { loading = null; reject(new Error("Turnstile did not load")); }; document.head.append(script);
});

/** Cloudflare's "are you human" box, if a site key is set. Inside a form it adds its proof as a hidden field; elsewhere `onToken` gets it. */
export function Captcha({ onToken }: { onToken?: (token: string) => void }) {
  const box = useRef<HTMLDivElement>(null); const told = useRef(onToken); useEffect(() => { told.current = onToken; });
  useEffect(() => {
    if (!key) return; let id: string | undefined; let live = true;
    load().then((turnstile) => { if (live) id = turnstile.render(box.current!, { sitekey: key, language: "fa", theme: document.documentElement.dataset.theme ?? "auto", size: "flexible", callback: (token: string) => told.current?.(token), "expired-callback": () => told.current?.("") }); }, (error) => console.error("[finely]", error));
    return () => { live = false; if (id) window.turnstile?.remove(id); };
  }, []);
  return key ? <div ref={box} className="field--wide" /> : null;
}
/** The proof a password check has to carry. */
export function needToken(token: string) { if (captchaOn && !token) throw new UserError("یک لحظه صبر کن تا تأیید انسان بودن تمام شود."); return token || undefined; }
