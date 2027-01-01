/** In-memory sliding window for single-instance deployments; multi-instance hosts need shared storage. */

type Bucket = { count: number; windowStart: number };

const buckets = new Map<string, Bucket>();

const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 20;

// Bound memory use when many distinct clients make requests.
const MAX_TRACKED_KEYS = 5_000;

export function checkRateLimit(key: string): { allowed: boolean; retryAfterMs?: number } {
  const now = Date.now();
  const existing = buckets.get(key);

  if (!existing || now - existing.windowStart > WINDOW_MS) {
    if (buckets.size >= MAX_TRACKED_KEYS) {
      buckets.clear(); // Coarse reset keeps memory bounded.
    }
    buckets.set(key, { count: 1, windowStart: now });
    return { allowed: true };
  }

  if (existing.count >= MAX_REQUESTS_PER_WINDOW) {
    return { allowed: false, retryAfterMs: WINDOW_MS - (now - existing.windowStart) };
  }

  existing.count += 1;
  return { allowed: true };
}

/** Best-effort rate-limit key only; X-Forwarded-For is spoofable and must not be used for auth. */
export function getClientKey(headers: Headers): string {
  const forwardedFor = headers.get('x-forwarded-for');
  const firstIp = forwardedFor?.split(',')[0]?.trim();
  return firstIp || 'unknown';
}
