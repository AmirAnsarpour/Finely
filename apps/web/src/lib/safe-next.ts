/** Resolves a user-supplied redirect, refusing anything that would leave this site. */
export function safeNext(next: string | null | undefined, base: string, fallback = "/app") {
  if (next?.startsWith("/")) {
    try { const url = new URL(next, base); if (url.origin === new URL(base).origin) return url; } catch { /* malformed */ }
  }
  return new URL(fallback, base);
}

const key = "finely.next"; const HOUR = 3_600_000;
export function keepNext(next: string) { try { localStorage.setItem(key, JSON.stringify({ next, at: Date.now() })); } catch { /* storage unavailable */ } }
/** The page a new user was invited to before signing up. An old one is forgotten: it no longer explains why they came. */
export function takeNext() {
  try {
    const { next, at } = JSON.parse(localStorage.getItem(key) ?? "{}"); localStorage.removeItem(key);
    if (typeof next === "string" && Date.now() - at < 24 * HOUR) { const url = safeNext(next, location.origin); return url.pathname + url.search; }
  } catch { /* storage unavailable */ }
  return "/app";
}

/** Where this site lives. Behind another web server the request only knows its own inside address, so SITE_URL says it. */
export const baseOf = (request: Request) => process.env.SITE_URL || request.url;
