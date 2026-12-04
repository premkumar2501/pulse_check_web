import { Queue } from "bullmq";
import type Redis from "ioredis";
import { createRedisConnection } from "../config/redis.js";

export const CHECK_QUEUE_NAME = "monitor-checks";
export const CHECK_JOB_NAME = "monitor-check";

export interface CheckJobData {
  monitorId: string;
}

export const checkQueueRedisConnection: Redis = createRedisConnection();

export const checkQueue = new Queue<
  CheckJobData,
  void,
  string
>(CHECK_QUEUE_NAME, {
  connection: checkQueueRedisConnection,
  defaultJobOptions: {
    attempts: 1,
    removeOnComplete: 100,
    removeOnFail: 500,
  },
});
