"use client";

import { useEffect, useMemo } from "react";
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
  const system = navigator.platform.includes("Mac") ? "macOS" : navigator.platform.includes("Win") ? "Windows" : /iPhone|iPad/.test(agent) ? "iPhone / iPad" : /Android/.test(agent) ? "Android" : "دستگاه ناشناس";
  return `${browser} · ${system}`;
}

export function SessionHeartbeat() {
  const supabase = useMemo(() => createClient(), []);

  useEffect(() => {
    let lastSent = 0;
    const send = async () => {
      if (document.visibilityState === "hidden" || Date.now() - lastSent < 60_000) return;
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const id = currentDeviceId();
      const revoked = await supabase.from("revoked_device_sessions").select("device_id").eq("device_id", id).maybeSingle();
      if (revoked.data) { localStorage.removeItem(deviceStorageKey); await supabase.auth.signOut({ scope: "local" }); return; }
      lastSent = Date.now();
      await supabase.from("user_sessions").upsert({ user_id: user.id, device_id: id, device_label: deviceLabel(), last_seen_at: new Date().toISOString() }, { onConflict: "user_id,device_id" });
    };
    void send();
    const interval = window.setInterval(() => void send(), 5 * 60_000);
    document.addEventListener("visibilitychange", send);
    return () => { window.clearInterval(interval); document.removeEventListener("visibilitychange", send); };
  }, [supabase]);

  return null;
}
