const cache = new Map<string, { expiresAt: number; response: Response }>();
const pending = new Map<string, Promise<Response>>();
const ttl = 60_000;
// Bumped by every write, so a read that started earlier can never be cached as fresh.
let generation = 0;

export const writes = () => generation;
function invalidate() { generation++; cache.clear(); pending.clear(); }

const PATIENCE = 12_000;
/** An overloaded gateway answers with a page of its own. That is turned into one kind of error every caller knows. */
async function ask(input: RequestInfo | URL, init?: RequestInit) {
  const response = await fetch(input, init); const { status } = response;
  if (status === 502 || status === 503 || status === 504 || status >= 520 && status < 540 || status === 429 && response.url.includes("/rest/v1/")) throw new TypeError(`Server is busy (${status})`);
  return response;
}

export async function cachedSupabaseFetch(input: RequestInfo | URL, init?: RequestInit) {
  const request = input instanceof Request ? input : undefined;
  const method = (init?.method ?? request?.method ?? "GET").toUpperCase();
  // Only says "still here". Counting it as a change would throw away the answers this page is waiting for.
  if (method !== "GET" && (request ? request.url : input.toString()).endsWith("/rpc/finely_heartbeat")) return ask(input, init);
  if (method !== "GET") {
    invalidate();
    try { return await ask(input, init); } finally { invalidate(); }
  }

  const url = request ? request.url : input.toString();
  const headers = new Headers(init?.headers ?? request?.headers);
  const key = [url, ...["authorization", "accept", "prefer", "range"].map((name) => headers.get(name) ?? "")].join("|");
  const hit = cache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.response.clone();

  let running = pending.get(key);
  if (!running) {
    const started = generation;
    const timeout = AbortSignal.timeout(PATIENCE);
    running = ask(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout }).then((response) => {
      if (response.ok && started === generation) cache.set(key, { expiresAt: Date.now() + ttl, response: response.clone() });
      return response;
    }).finally(() => { if (pending.get(key) === running) pending.delete(key); });
    pending.set(key, running);
  }
  return (await running).clone();
}
