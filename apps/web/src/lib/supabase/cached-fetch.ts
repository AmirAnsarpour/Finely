const cache = new Map<string, { expiresAt: number; response: Response }>();
const pending = new Map<string, Promise<Response>>();
const ttl = 60_000;

function cacheKey(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  const headers = new Headers(init?.headers ?? request?.headers);
  return `${url}|${headers.get("authorization") ?? ""}|${headers.get("accept") ?? ""}`;
}

export async function cachedSupabaseFetch(input: RequestInfo | URL, init?: RequestInit) {
  const method = (init?.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  if (method !== "GET") {
    cache.clear();
    return fetch(input, init);
  }

  const key = cacheKey(input, init);
  const hit = cache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.response.clone();

  const running = pending.get(key);
  if (running) return (await running).clone();

  const request = fetch(input, init).then((response) => {
    if (response.ok) cache.set(key, { expiresAt: Date.now() + ttl, response: response.clone() });
    return response;
  }).finally(() => pending.delete(key));
  pending.set(key, request);
  return request;
}
