import { connection } from "next/server";
import { getSupabaseConfig } from "@/lib/supabase/config";

let last: { at: number; answer: Promise<boolean> } | null = null;
async function databaseAnswers() {
  try {
    const { url, publishableKey } = getSupabaseConfig();
    // Whatever it says about rights, it answered. Only a gateway error or silence means it is down.
    const response = await fetch(`${url}/rest/v1/profiles?select=id&limit=1`, { headers: { apikey: publishableKey, "Accept-Profile": "finely" }, cache: "no-store", signal: AbortSignal.timeout(5_000) }); return response.status < 500;
  } catch { return false; }
}
/** For an uptime service: 200 while the site and its database answer, otherwise 503. Says nothing else. */
export async function GET() {
  await connection();
  if (!last || last.at < Date.now() - 10_000) last = { at: Date.now(), answer: databaseAnswers() };
  const ok = await last.answer; return Response.json({ ok }, { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
