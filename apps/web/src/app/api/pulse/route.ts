import { after, type NextRequest } from "next/server";
import { serviceClient } from "@/lib/supabase/service";
import { addressOf, allowed, record } from "@/lib/supabase/watch";

/** Errors and waiting times from browsers. Answers at once and does the work afterwards. */
export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin"); const done = new Response(null, { status: 204 });
  if (!origin || URL.parse(origin)?.host !== request.headers.get("host") || Number(request.headers.get("content-length") ?? 0) > 2_000) return done;
  const text = await request.text(); if (text.length > 2_000) return done;
  let body: Record<string, unknown>; try { body = JSON.parse(text) ?? {}; } catch { return done; }
  after(async () => {
    // Many people share one address behind a mobile operator, so this is only meant to stop a script.
    if (!await allowed("pulse", addressOf(request.headers), 600, 60)) return;
    if (body.kind === "error" && typeof body.message === "string") return record({ source: "browser", code: String(body.code ?? ""), message: body.message.slice(0, 600), path: String(body.path ?? "/") });
    const ms = Number(body.ms); if (body.kind === "speed" && ms >= 0 && ms < 600_000) await serviceClient()?.rpc("finely_log_speed", { p_ms: Math.round(ms), p_busy: body.busy === true });
  });
  return done;
}
