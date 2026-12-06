import { HttpError } from "./httpError.js";

const requestsByKey = new Map<string, number[]>();

export function enforceInMemoryRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  now = Date.now(),
  message = "Too many test notifications. Try again later.",
  onLimit?: () => void,
): void {
  const activeRequests = (requestsByKey.get(key) ?? []).filter(
    (timestamp) => now - timestamp < windowMs,
  );
  if (activeRequests.length >= limit) {
    onLimit?.();
    throw new HttpError(429, message);
  }

  activeRequests.push(now);
  requestsByKey.set(key, activeRequests);

  if (requestsByKey.size > 10_000) {
    for (const [storedKey, timestamps] of requestsByKey) {
      if (timestamps.every((timestamp) => now - timestamp >= windowMs)) {
        requestsByKey.delete(storedKey);
      }
    }
  }
}
