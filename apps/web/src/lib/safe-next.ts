/** Resolves a user-supplied redirect, refusing anything that would leave this site. */
export function safeNext(next: string | null | undefined, base: string, fallback = "/app") {
  if (next?.startsWith("/")) {
    try { const url = new URL(next, base); if (url.origin === new URL(base).origin) return url; } catch { /* malformed */ }
  }
  return new URL(fallback, base);
}
