type CacheEntry<T> = { data?: T; request?: Promise<T> };

const entries = new Map<string, CacheEntry<unknown>>();

export function peekQuery<T>(key: string) {
  return entries.get(key)?.data as T | undefined;
}

export async function cachedQuery<T>(key: string, load: () => Promise<T>, fresh = false) {
  const entry = (entries.get(key) ?? {}) as CacheEntry<T>;
  if (!fresh && entry.data !== undefined) return entry.data;
  if (!fresh && entry.request) return entry.request;

  const request = load().then((data) => {
    entries.set(key, { data });
    return data;
  }).finally(() => {
    const current = entries.get(key) as CacheEntry<T> | undefined;
    if (current?.request) entries.set(key, { data: current.data });
  });

  entries.set(key, { data: fresh ? entry.data : undefined, request });
  return request;
}

export function invalidateQuery(key: string) {
  entries.delete(key);
}
