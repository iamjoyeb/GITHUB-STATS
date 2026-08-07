/**
 * Tiny in-memory TTL cache.
 *
 * Serverless instances don't share memory, but Vercel keeps warm instances
 * alive between invocations, so this still absorbs bursts of traffic and
 * reduces upstream GitHub API calls. The authoritative cache is the
 * `Cache-Control` header (s-maxage) applied by the Vercel edge/CDN.
 */

interface CacheEntry {
  value: unknown;
  expires: number;
}

const cache = new Map<string, CacheEntry>();

export const CACHE_TTL = 10 * 60 * 1000; // 10 min (aligned with the CDN Cache-Control so contributions refresh every ~10 min)

function sweep(): void {
  if (cache.size < 500) return;
  const now = Date.now();
  for (const [key, entry] of cache) {
    if (entry.expires <= now) cache.delete(key);
  }
}

export async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  sweep();
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && hit.expires > now) return hit.value as T;
  const value = await fn();
  cache.set(key, { value, expires: now + ttlMs });
  return value;
}
