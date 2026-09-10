/**
 * Minimal in-memory sliding-window rate limiter.
 *
 * This is intentionally simple and dependency-free, which is enough for a
 * single-instance deployment. It is NOT sufficient once this app runs on
 * more than one server instance/region, because each instance keeps its own
 * counters. If you deploy this behind a multi-instance host (e.g. serverless
 * with multiple concurrent regions), swap this for a shared store such as
 * Upstash Redis or Vercel KV — the swap is isolated to this file.
 */

type Bucket = { count: number; windowStart: number };

const buckets = new Map<string, Bucket>();

const WINDOW_MS = 60_000; // 1 minute window
const MAX_REQUESTS_PER_WINDOW = 20;

// Prevent unbounded memory growth from many distinct IPs over a long
// process lifetime.
const MAX_TRACKED_KEYS = 5_000;

export function checkRateLimit(key: string): { allowed: boolean; retryAfterMs?: number } {
  const now = Date.now();
  const existing = buckets.get(key);

  if (!existing || now - existing.windowStart > WINDOW_MS) {
    if (buckets.size >= MAX_TRACKED_KEYS) {
      buckets.clear(); // coarse but safe: never let this grow unbounded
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

/**
 * Best-effort client identifier. Never trust this for authentication —
 * X-Forwarded-For can be spoofed by the caller unless you're certain your
 * host (e.g. Vercel) sets it itself and strips client-supplied copies.
 * It's fine here because the only consequence of getting it wrong is a
 * slightly looser rate limit, not an authorization decision.
 */
export function getClientKey(headers: Headers): string {
  const forwardedFor = headers.get('x-forwarded-for');
  const firstIp = forwardedFor?.split(',')[0]?.trim();
  return firstIp || 'unknown';
}
