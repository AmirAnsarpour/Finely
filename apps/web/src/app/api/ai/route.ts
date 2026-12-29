import type { NextRequest } from "next/server";
import { bodyOf, forgetState, guarded, isOn, NOT_YOURS, passer, readConnection, say, saveConnection, visitor } from "@/lib/ai-server";
import { must } from "@/lib/errors";
import { serviceClient } from "@/lib/supabase/service";
import { adminIds } from "@/lib/supabase/watch";

/** Whether the helpers are on. The connection itself is only described to the admin, and the key to nobody. */
export const GET = (request: NextRequest) => guarded(async () => {
  const who = await passer(request); if (!who) return say(401, { message: "وارد نشده‌ای." });
  if (!who.admin) return say(200, { on: await isOn(), admin: false, ...(adminIds().length ? {} : { unclaimed: who.id }) });
  if (!(await visitor(request))?.admin) return say(401, { message: "نشستت منقضی شده است. دوباره وارد شو." }); const saved = await readConnection();
  const usage = saved && (await serviceClient()!.rpc("finely_ai_report")).data; return say(200, { on: Boolean(saved), admin: true, settings: saved?.settings, usage: usage ?? [] });
});
export const PUT = (request: NextRequest) => guarded(async () => { const who = await visitor(request); if (!who?.admin) return NOT_YOURS(); await saveConnection(await bodyOf(request, 4_000)); return say(200, {}); });
export const DELETE = (request: NextRequest) => guarded(async () => { const who = await visitor(request); if (!who?.admin) return NOT_YOURS(); must(await serviceClient()!.from("ai_settings").delete().eq("id", true)); forgetState(); return say(200, {}); });
