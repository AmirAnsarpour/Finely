import { forgetAiKeys } from "@/lib/ai";
import { removeLock } from "@/lib/lock";
import { askApp } from "@/lib/native";
import { forgetOutbox } from "@/lib/outbox";
import { dropPush } from "@/lib/reminders";
import { forgetCopies } from "@/lib/start";
import { createClient } from "@/lib/supabase/client";

/** What must not stay behind on this device for the next person. With `all`, for a deleted account, everything Finely ever kept here. */
export async function forgetDevice(all = false) {
  void askApp("sms.off"); await dropPush().catch((error) => console.error("[finely]", error)); forgetAiKeys(); forgetCopies(); forgetOutbox(); sessionStorage.clear(); if ("caches" in window) await caches.delete("finely-share").catch(() => {});
  if (all) for (const key of Object.keys(localStorage)) if (key.startsWith("finely.") && !["finely.theme", "finely.black"].includes(key)) localStorage.removeItem(key);
}

/** Ends the login in this browser even when the server cannot be told. The lock goes last: without that order, cutting the network would be a way around it. */
export async function endLogin() {
  await createClient().auth.signOut({ scope: "local" }).catch(() => { /* offline: the cookies go anyway */ });
  for (const name of document.cookie.split("; ").map((part) => part.split("=")[0]).filter((part) => part.startsWith("sb-"))) document.cookie = `${name}=; path=/; max-age=0`;
  removeLock();
}
export async function signOutHere() {
  const device = localStorage.getItem("finely.device-id"); await forgetDevice(); if (device) await createClient().from("user_sessions").delete().eq("device_id", device).abortSignal(AbortSignal.timeout(5_000));
  await endLogin(); window.location.replace("/"); // full load, so no cached data outlives the session
}
