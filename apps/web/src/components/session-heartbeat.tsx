"use client";

import { useEffect } from "react";
import { isMissing } from "@/lib/errors";
import { endLogin, forgetDevice } from "@/lib/leave";
import { createClient } from "@/lib/supabase/client";

const deviceStorageKey = "finely.device-id";

export function currentDeviceId() {
  let value = localStorage.getItem(deviceStorageKey);
  if (!value) {
    value = crypto.randomUUID();
    localStorage.setItem(deviceStorageKey, value);
  }
  return value;
}

function deviceLabel() {
  const agent = navigator.userAgent;
  const browser = agent.includes("Edg/") ? "Microsoft Edge" : agent.includes("Firefox/") ? "Firefox" : agent.includes("Chrome/") ? "Chrome" : agent.includes("Safari/") ? "Safari" : "مرورگر";
  const system = /iPhone|iPad/.test(agent) ? "iPhone / iPad" : /Android/.test(agent) ? "Android" : navigator.platform.includes("Mac") ? "macOS" : navigator.platform.includes("Win") ? "Windows" : "دستگاه ناشناس";
  return `${browser} · ${system}`;
}

async function leave() {
  localStorage.removeItem(deviceStorageKey);
  await forgetDevice();
  await endLogin();
  window.location.replace("/login?notice=signed-out");
}

export function SessionHeartbeat() {
  useEffect(() => {
    let lastSent = 0;
    const send = async () => {
      if (document.visibilityState === "hidden" || Date.now() - lastSent < 120_000) return;
      lastSent = Date.now();
      const db = createClient(); const id = currentDeviceId();
      const beat = await db.rpc("finely_heartbeat", { p_device: id, p_label: deviceLabel() });
      if (!beat.error) { if (beat.data === false) return leave(); return; }
      if (!isMissing(beat.error)) return; // overloaded or offline: the next one will do
      const { data: { user }, error } = await db.auth.getUser();
      // The server forgets a revoked session, so only a definite rejection signs out; a network failure must not.
      if (error && (error.name === "AuthSessionMissingError" || error.status === 401 || error.status === 403)) return leave();
      if (!user) { lastSent = 0; return; }
      const revoked = await db.from("revoked_device_sessions").select("device_id").eq("device_id", id).maybeSingle();
      if (revoked.data) return leave();
      await db.from("user_sessions").upsert({ user_id: user.id, device_id: id, device_label: deviceLabel(), last_seen_at: new Date().toISOString() }, { onConflict: "user_id,device_id" });
    };
    const run = () => { send().catch((error) => console.error("[finely]", error)); };
    run();
    const interval = window.setInterval(run, 5 * 60_000 + Math.random() * 60_000);
    document.addEventListener("visibilitychange", run);
    return () => { window.clearInterval(interval); document.removeEventListener("visibilitychange", run); };
  }, []);

  return null;
}
