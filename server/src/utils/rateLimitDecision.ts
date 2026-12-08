/**
 * Decides whether a fixed-window counter is still inside its limit.
 * `ttlMs` is the remaining window; a non-positive TTL falls back to `windowMs`.
 */
export function decideRateLimit(
  count: number,
  limit: number,
  ttlMs: number,
  windowMs: number,
): { allowed: boolean; retryAfterSec: number } {
  const remainingMs = ttlMs > 0 ? ttlMs : windowMs;
  const retryAfterSec = Math.max(1, Math.ceil(remainingMs / 1000));
  return {
    allowed: Number.isFinite(count) && count <= limit,
    retryAfterSec,
  };
}
