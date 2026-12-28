import type { Instrumentation } from "next";

/** Everything that breaks while the server answers a request ends up on /app/health. */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production") return;
  const { record } = await import("@/lib/supabase/watch"); const { code, message, name } = (error ?? {}) as { code?: string; message?: string; name?: string };
  await record({ source: "server", code: String(code ?? name ?? "ERROR"), message: message ?? String(error), path: context.routePath || request.path });
};
