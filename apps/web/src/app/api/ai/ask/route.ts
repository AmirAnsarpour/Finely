import type { NextRequest } from "next/server";
import { bodyOf, guarded, runTask, say, visitor } from "@/lib/ai-server";

export const maxDuration = 180;
/** { task, … }: one of a few fixed tasks. What the model is told is written here, never by the browser. */
export const POST = (request: NextRequest) => guarded(async () => { const who = await visitor(request); if (!who) return say(401, { message: "نشستت منقضی شده است. دوباره وارد شو." }); return runTask(await bodyOf(request, who.admin ? 200_000 : 2_000), who, request.signal); });
