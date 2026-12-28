"use client";

import { useSyncExternalStore } from "react";

/** Finely's Android app shows this same site and adds what a browser cannot do. It puts `FinelyApp` on the page (apps/android, MainActivity.answer). */
type Questions = { "sms.state": boolean; "sms.connect": boolean; "sms.ask": boolean; "sms.off": boolean; shared: string | null; save: boolean; "finger.has": boolean; "finger.ask": boolean; look: boolean };
type Port = { postMessage(text: string): void; onmessage: ((event: MessageEvent<string>) => void) | null };
const port = () => (globalThis as { FinelyApp?: Port }).FinelyApp;
const open = new Map<number, (value: never) => void>(); let last = 0;

export const inApp = () => Boolean(port());
const never = () => () => { /* a page does not move in or out of the app */ };
export const useInApp = () => useSyncExternalStore(never, inApp, () => false);
/** Null outside the app. Has no time limit of its own: some answers wait for the person. */
export function askApp<K extends keyof Questions>(what: K, more: Record<string, string> = {}): Promise<Questions[K] | null> {
  const app = port(); if (!app) return Promise.resolve(null);
  app.onmessage ??= (event) => { const { id, value } = JSON.parse(event.data) as { id: number; value: never }; open.get(id)?.(value); open.delete(id); };
  return new Promise((resolve) => { const id = ++last; open.set(id, resolve); app.postMessage(JSON.stringify({ ...more, id, do: what })); });
}
