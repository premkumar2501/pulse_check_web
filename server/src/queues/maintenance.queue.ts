import { Queue } from "bullmq";
import type Redis from "ioredis";
import { createRedisConnection } from "../config/redis.js";

export const MAINTENANCE_QUEUE_NAME = "maintenance-windows";
export const MAINTENANCE_TICK_JOB_NAME = "maintenance:tick";

export interface MaintenanceTickJobData {
  kind: "tick";
}

export const maintenanceQueueRedisConnection: Redis = createRedisConnection();

export const maintenanceQueue = new Queue<
  MaintenanceTickJobData,
  void,
  typeof MAINTENANCE_TICK_JOB_NAME
>(MAINTENANCE_QUEUE_NAME, {
  connection: maintenanceQueueRedisConnection,
  defaultJobOptions: {
    attempts: 1,
    removeOnComplete: 100,
    removeOnFail: 500,
  },
});
