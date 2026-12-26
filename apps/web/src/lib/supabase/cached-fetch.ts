const cache = new Map<string, { expiresAt: number; response: Response }>();
const pending = new Map<string, Promise<Response>>();
const ttl = 60_000;
// Bumped by every write, so a read that started earlier can never be cached as fresh.
let generation = 0;

function invalidate() { generation++; cache.clear(); pending.clear(); }

export async function cachedSupabaseFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const method = (init?.method ?? request?.method ?? "GET").toUpperCase();
  if (method !== "GET") {
    invalidate();
    try { return await fetch(input, init); } finally { invalidate(); }
  }

  const url = request ? request.url : input.toString();
  const headers = new Headers(init?.headers ?? request?.headers);
  const key = [url, ...["authorization", "accept", "prefer", "range"].map((name) => headers.get(name) ?? "")].join("|");
  const hit = cache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.response.clone();

  let running = pending.get(key);
  if (!running) {
    const started = generation;
    running = fetch(input, init).then((response) => {
      if (response.ok && started === generation) cache.set(key, { expiresAt: Date.now() + ttl, response: response.clone() });
      return response;
    }).finally(() => { if (pending.get(key) === running) pending.delete(key); });
    pending.set(key, running);
  }
  return (await running).clone();
}
