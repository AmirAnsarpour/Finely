"use client";

import { useSyncExternalStore } from "react";
import { UserError } from "@/lib/errors";
import { LOCK_KEY, OPEN_KEY } from "@/lib/lock-key";
import { askApp, inApp } from "@/lib/native";

/**
 * A lock on this device only: it is for someone who picks up an open phone. It does not replace the login and does not
 * encrypt what the browser keeps. The PIN itself is never stored, and a forgotten one is answered by logging in again.
 */
export type Lock = { salt: string; hash: string; size: number; /** Seconds the app may be out of sight before it closes. */ after: number; /** The fingerprint or face credential, if there is one. */ passkey?: string };
type Tries = { count: number; until: number };
const TRIES_KEY = "finely.lock.tries"; const ROUNDS = 310_000; const FREE_TRIES = 5;
const root = () => document.documentElement;
const encode = (bytes: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const decode = (text: string) => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (char) => char.charCodeAt(0));
const random = (size: number) => crypto.getRandomValues(new Uint8Array(size));
const read = <T,>(key: string): T | null => { try { return JSON.parse(localStorage.getItem(key) ?? "null") as T | null; } catch { return null; } };

const changed = () => window.dispatchEvent(new Event("finely:lock"));
const watch = (call: () => void) => { window.addEventListener("finely:lock", call); window.addEventListener("storage", call); return () => { window.removeEventListener("finely:lock", call); window.removeEventListener("storage", call); }; };
export const readLock = () => read<Lock>(LOCK_KEY);
/** A plain text, so React can compare it. */
const snapshot = () => { try { return localStorage.getItem(LOCK_KEY); } catch { return null; } };
export function useLock(): Lock | null { const text = useSyncExternalStore(watch, snapshot, () => null); return text ? JSON.parse(text) as Lock : null; }
export const useLocked = () => useSyncExternalStore(watch, () => root().hasAttribute("data-locked"), () => false);
/** The browser only has these on https and on this computer itself. */
export const canLock = () => Boolean(globalThis.crypto?.subtle);

/** Persian and Arabic digits count as the same key. */
export const digitsOf = (text: string) => text.replace(/[۰-۹٠-٩]/g, (char) => String(char.charCodeAt(0) & 15)).replace(/\D/g, "");
async function hashOf(pin: string, salt: Uint8Array<ArrayBuffer>) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  return encode(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: ROUNDS }, key, 256));
}

export async function setPin(text: string, after: number) {
  const pin = digitsOf(text); if (pin.length < 4 || pin.length > 8) throw new UserError("رمز باید ۴ تا ۸ رقم باشد.");
  if (/^(\d)\1+$/.test(pin) || "0123456789".includes(pin) || "9876543210".includes(pin)) throw new UserError("این رمز خیلی راحت حدس زده می‌شود. یک رمز دیگر انتخاب کن.");
  const salt = random(16); save({ ...readLock(), salt: encode(salt), hash: await hashOf(pin, salt), size: pin.length, after });
}
function save(lock: Lock) {
  try { localStorage.setItem(LOCK_KEY, JSON.stringify(lock)); localStorage.removeItem(TRIES_KEY); sessionStorage.setItem(OPEN_KEY, String(Date.now())); } catch { throw new UserError("مرورگر اجازهٔ ذخیره روی این دستگاه را نمی‌دهد."); }
  changed();
}
export const setAfter = (after: number) => { const lock = readLock(); if (lock) save({ ...lock, after }); };
export function removeLock() { for (const key of [LOCK_KEY, TRIES_KEY]) localStorage.removeItem(key); root().removeAttribute("data-locked"); changed(); }

/** How long to wait before the next try, in milliseconds. */
export const waitLeft = () => Math.max(0, (read<Tries>(TRIES_KEY)?.until ?? 0) - Date.now());
/** Counts wrong tries across reloads. After five, each one doubles the wait, up to a quarter of an hour. */
export async function checkPin(text: string) {
  const lock = readLock(); if (!lock) return true; if (waitLeft()) return false;
  if (await hashOf(digitsOf(text), decode(lock.salt)) === lock.hash) { localStorage.removeItem(TRIES_KEY); return true; }
  const count = (read<Tries>(TRIES_KEY)?.count ?? 0) + 1; const over = count - FREE_TRIES;
  localStorage.setItem(TRIES_KEY, JSON.stringify({ count, until: over < 0 ? 0 : Date.now() + Math.min(900, 30 * 2 ** over) * 1000 })); return false;
}

export function unlock() { sessionStorage.setItem(OPEN_KEY, String(Date.now())); root().removeAttribute("data-locked"); changed(); }
export function lockNow() { if (!readLock() || root().hasAttribute("data-locked")) return; sessionStorage.removeItem(OPEN_KEY); root().setAttribute("data-locked", ""); changed(); }
/** Closes the app when it has been out of sight for too long. */
export function watchAbsence() {
  const see = () => {
    const lock = readLock(); if (!lock || root().hasAttribute("data-locked")) return; const left = Number(sessionStorage.getItem(OPEN_KEY));
    if (document.visibilityState === "hidden") { if (lock.after === 0) lockNow(); else sessionStorage.setItem(OPEN_KEY, String(Date.now())); }
    else if (!left || Date.now() - left > lock.after * 1000) lockNow();
  };
  // Time spent looking at the app does not count as absence, also when the browser never says goodbye.
  const stay = setInterval(() => { if (document.visibilityState === "visible" && readLock() && !root().hasAttribute("data-locked")) sessionStorage.setItem(OPEN_KEY, String(Date.now())); }, 10_000);
  see(); document.addEventListener("visibilitychange", see); window.addEventListener("pagehide", see); window.addEventListener("pageshow", see);
  return () => { clearInterval(stay); document.removeEventListener("visibilitychange", see); window.removeEventListener("pagehide", see); window.removeEventListener("pageshow", see); };
}

/** Stands in the place of a credential where the Android app asks the phone itself. */
const APP = "app";
export async function hasSensor() { try { if (inApp()) return await askApp("finger.has") === true; return Boolean(await window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable()); } catch { return false; } }
/** Asks the device for a credential that only opens with a fingerprint, a face or the device's own code. Nothing goes to a server. */
export async function addSensor() {
  const lock = readLock(); if (!lock) return;
  try {
    if (inApp()) { if (await askApp("finger.ask") !== true) throw new Error("no"); return save({ ...lock, passkey: APP }); }
    const made = await navigator.credentials.create({ publicKey: { challenge: random(32), rp: { name: "Finely" }, user: { id: random(16), name: "قفل Finely", displayName: "قفل Finely" }, pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }], authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" }, timeout: 60_000 } }) as PublicKeyCredential | null;
    if (!made) throw new Error("empty"); save({ ...lock, passkey: encode(made.rawId) });
  } catch { throw new UserError("اثر انگشت یا چهره ثبت نشد. رمزت همچنان کار می‌کند."); }
}
export const dropSensor = () => { const lock = readLock(); if (lock) save({ ...lock, passkey: undefined }); };
/** False when the person closed the question or the device did not recognise them; the PIN is always there. */
export async function askSensor() {
  const lock = readLock(); if (!lock?.passkey) return false; if (lock.passkey === APP) return await askApp("finger.ask") === true; const challenge = random(32);
  try {
    const got = await navigator.credentials.get({ publicKey: { challenge, allowCredentials: [{ type: "public-key", id: decode(lock.passkey), transports: ["internal"] }], userVerification: "required", timeout: 60_000 } }) as PublicKeyCredential | null; if (!got) return false;
    const { authenticatorData, clientDataJSON } = got.response as AuthenticatorAssertionResponse; const client = JSON.parse(new TextDecoder().decode(clientDataJSON)) as { challenge: string; origin: string };
    // Bit 2 says that a person was recognised, not only that someone touched the device.
    return encode(got.rawId) === lock.passkey && client.challenge === encode(challenge) && client.origin === location.origin && Boolean(new Uint8Array(authenticatorData)[32] & 4);
  } catch { return false; }
}
