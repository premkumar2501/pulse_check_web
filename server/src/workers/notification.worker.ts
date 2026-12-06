import { Worker, type Job } from "bullmq";
import mongoose from "mongoose";
import type Redis from "ioredis";
import { env } from "../config/env.js";
import { createRedisConnection } from "../config/redis.js";
import {
  notificationQueue,
  notificationQueueRedisConnection,
  NOTIFICATION_QUEUE_NAME,
  type NotificationJobData,
} from "../queues/notification.queue.js";
import { deliverNotification } from "../services/notificationDelivery.service.js";

let worker: Worker<NotificationJobData, void, string> | undefined;
let workerRedisConnection: Redis | undefined;
let shuttingDown = false;

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : "UnknownError";
}

function logError(event: string, error: unknown): void {
  console.error(JSON.stringify({ event, errorName: errorName(error) }));
}

async function processNotification(
  job: Job<NotificationJobData, void, string>,
): Promise<void> {
  await deliverNotification(
    job.data,
    job.attemptsMade,
    job.opts.attempts ?? 5,
  );
}

async function closeResource(
  label: string,
  close: () => Promise<unknown>,
): Promise<void> {
  try {
    await close();
  } catch (error: unknown) {
    logError(`notification_worker_shutdown_${label}_failed`, error);
  }
}

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.info(
    JSON.stringify({ event: "notification_worker_shutdown_started", signal }),
  );

  if (worker) await closeResource("worker", () => worker!.close());
  await closeResource("queue", () => notificationQueue.close());
  if (
    notificationQueueRedisConnection.status !== "end" &&
    notificationQueueRedisConnection.status !== "close"
  ) {
    await closeResource("queue_redis", () =>
      notificationQueueRedisConnection.quit(),
    );
  }
  if (
    workerRedisConnection &&
    workerRedisConnection.status !== "end" &&
    workerRedisConnection.status !== "close"
  ) {
    await closeResource("worker_redis", () => workerRedisConnection!.quit());
  }
  await closeResource("mongo", () => mongoose.disconnect());
  console.info(
    JSON.stringify({ event: "notification_worker_shutdown_complete" }),
  );
}

process.once("SIGINT", () => {
  void shutdown("SIGINT");
});
process.once("SIGTERM", () => {
  void shutdown("SIGTERM");
});

async function startWorker(): Promise<void> {
  mongoose.set("strictQuery", true);
  await mongoose.connect(env.DATABASE_URL);
  console.info(JSON.stringify({ event: "notification_worker_mongo_connected" }));
  if (shuttingDown) return;
  await notificationQueue.waitUntilReady();
  if (shuttingDown) return;

  workerRedisConnection = createRedisConnection();
  worker = new Worker<NotificationJobData, void, string>(
    NOTIFICATION_QUEUE_NAME,
    processNotification,
    {
      connection: workerRedisConnection,
      concurrency: env.NOTIFY_CONCURRENCY,
    },
  );
  worker.on("failed", (job, error) => {
    console.error(
      JSON.stringify({
        event: "notification_job_failed",
        jobId: job?.id ?? null,
        channelId: job?.data.channelId ?? null,
        incidentId: job?.data.incidentId ?? null,
        errorName: errorName(error),
      }),
    );
  });
  worker.on("error", (error) =>
    logError("notification_worker_error", error),
  );
  await worker.waitUntilReady();
  if (shuttingDown) return;
  console.info(
    JSON.stringify({
      event: "notification_worker_started",
      concurrency: env.NOTIFY_CONCURRENCY,
    }),
  );
}

void startWorker().catch(async (error: unknown) => {
  logError("notification_worker_start_failed", error);
  process.exitCode = 1;
  await shutdown("startup_error");
});
