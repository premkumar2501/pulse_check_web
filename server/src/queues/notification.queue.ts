import { Queue } from "bullmq";
import type Redis from "ioredis";
import { createRedisConnection } from "../config/redis.js";
import type { AlertEvent } from "../models/alertChannel.model.js";

export const NOTIFICATION_QUEUE_NAME = "notifications";
export const NOTIFICATION_JOB_NAME = "deliver-alert";

export interface NotificationJobData {
  channelId: string;
  incidentId: string;
  monitorId: string;
  event: AlertEvent;
}

export const notificationQueueRedisConnection: Redis = createRedisConnection();

export const notificationQueue = new Queue<
  NotificationJobData,
  void,
  string
>(NOTIFICATION_QUEUE_NAME, {
  connection: notificationQueueRedisConnection,
  defaultJobOptions: {
    attempts: 5,
    backoff: { type: "exponential", delay: 5000 },
    removeOnComplete: 1000,
    removeOnFail: 1000,
  },
});
