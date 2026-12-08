import Redis from "ioredis";
import { env } from "./env.js";

export function createRedisConnection(): Redis {
  return new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: null,
  });
}

/**
 * Short-timeout Redis client for rate limits and readiness.
 * BullMQ keeps its own connections because it requires unlimited retries.
 */
export const platformRedis = new Redis(env.REDIS_URL, {
  lazyConnect: true,
  maxRetriesPerRequest: 1,
  enableOfflineQueue: false,
  connectTimeout: 1_500,
});

platformRedis.on("error", () => {
  // Readiness and rate-limit responses report the outage. Do not log the URL.
});
