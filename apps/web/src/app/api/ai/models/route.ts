import type { NextRequest } from "next/server";
import { listModels } from "@/lib/ai-client";
import { bodyOf, connectionFrom, guarded, NOT_YOURS, say, visitor } from "@/lib/ai-server";

export const POST = (request: NextRequest) => guarded(async () => { const who = await visitor(request); if (!who?.admin) return NOT_YOURS(); return say(200, { models: await listModels(await connectionFrom(await bodyOf(request, 4_000)), AbortSignal.timeout(20_000)) }); });
