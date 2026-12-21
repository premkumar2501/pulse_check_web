import { Queue } from "bullmq";
import type Redis from "ioredis";
import { createRedisConnection } from "../config/redis.js";

export const SSL_QUEUE_NAME = "ssl-monitoring";
export const SSL_DAILY_JOB_NAME = "ssl:daily";
export const SSL_CHECK_JOB_NAME = "ssl:check";

export interface SslDailyJobData {
  kind: "daily";
}

export interface SslCheckJobData {
  monitorId: string;
}

export type SslJobData = SslDailyJobData | SslCheckJobData;

export const sslQueueRedisConnection: Redis = createRedisConnection();

export const sslQueue = new Queue<SslJobData, void, string>(SSL_QUEUE_NAME, {
  connection: sslQueueRedisConnection,
  defaultJobOptions: {
    attempts: 1,
    removeOnComplete: 500,
    removeOnFail: 500,
  },
});

/** Adds one monitor-only SSL check job with a deterministic optional id. */
export async function enqueueSslCheck(
  monitorId: string,
  options: { delayMs?: number; jobId?: string } = {},
): Promise<void> {
  await sslQueue.add(
    SSL_CHECK_JOB_NAME,
    { monitorId },
    {
      ...(options.delayMs === undefined ? {} : { delay: options.delayMs }),
      ...(options.jobId === undefined ? {} : { jobId: options.jobId }),
    },
  );
}

/** Enqueues an immediate check with a unique job id so repeated updates remain safe. */
export async function enqueueImmediateSslCheck(monitorId: string): Promise<void> {
  await enqueueSslCheck(monitorId, {
    jobId: `ssl-now-${monitorId}-${Date.now()}`,
  });
}
