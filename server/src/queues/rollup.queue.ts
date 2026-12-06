import { Queue } from "bullmq";
import type Redis from "ioredis";
import { createRedisConnection } from "../config/redis.js";

export const ROLLUP_QUEUE_NAME = "rollups";
export const ROLLUP_HOURLY_JOB = "rollup-hourly";
export const ROLLUP_DAILY_JOB = "rollup-daily";

export type RollupJobData =
  | { kind: "hourly" }
  | { kind: "daily" };

export const rollupQueueRedisConnection: Redis = createRedisConnection();

export const rollupQueue = new Queue<RollupJobData, void, string>(
  ROLLUP_QUEUE_NAME,
  {
    connection: rollupQueueRedisConnection,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: "exponential", delay: 5000 },
      removeOnComplete: 100,
      removeOnFail: 500,
    },
  },
);
