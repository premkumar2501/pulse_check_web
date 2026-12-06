import { Worker, type Job } from "bullmq";
import mongoose from "mongoose";
import type Redis from "ioredis";
import { env } from "../config/env.js";
import { createRedisConnection } from "../config/redis.js";
import {
  ROLLUP_DAILY_JOB,
  ROLLUP_HOURLY_JOB,
  ROLLUP_QUEUE_NAME,
  rollupQueue,
  rollupQueueRedisConnection,
  type RollupJobData,
} from "../queues/rollup.queue.js";
import { backfillRollups, rollupDay, rollupHour } from "../services/rollup.service.js";
import {
  dayBucketStart,
  hourBucketStart,
  DAY_MS,
  HOUR_MS,
} from "../utils/buckets.js";
import { detectMongoPercentileSupport } from "../utils/mongoCapabilities.js";

let worker: Worker<RollupJobData, void, string> | undefined;
let workerRedisConnection: Redis | undefined;
let shuttingDown = false;

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : "UnknownError";
}

function logError(event: string, error: unknown): void {
  console.error(JSON.stringify({ event, errorName: errorName(error) }));
}

async function processRollup(job: Job<RollupJobData, void, string>): Promise<void> {
  const startedAt = Date.now();
  const now = new Date();
  const result =
    job.data.kind === "hourly"
      ? await rollupHour(new Date(hourBucketStart(now).getTime() - HOUR_MS))
      : await rollupDay(new Date(dayBucketStart(now).getTime() - DAY_MS));
  console.info(
    JSON.stringify({
      event: "rollup_bucket_completed",
      granularity: job.data.kind === "hourly" ? "hour" : "day",
      bucketsProcessed: 1,
      monitorsProcessed: result.monitors,
      durationMs: Date.now() - startedAt,
    }),
  );
}

async function closeResource(
  label: string,
  close: () => Promise<unknown>,
): Promise<void> {
  try {
    await close();
  } catch (error: unknown) {
    logError(`rollup_worker_shutdown_${label}_failed`, error);
  }
}

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.info(JSON.stringify({ event: "rollup_worker_shutdown_started", signal }));

  if (worker) await closeResource("worker", () => worker!.close());
  await closeResource("queue", () => rollupQueue.close());
  if (
    rollupQueueRedisConnection.status !== "end" &&
    rollupQueueRedisConnection.status !== "close"
  ) {
    await closeResource("queue_redis", () => rollupQueueRedisConnection.quit());
  }
  if (
    workerRedisConnection &&
    workerRedisConnection.status !== "end" &&
    workerRedisConnection.status !== "close"
  ) {
    await closeResource("worker_redis", () => workerRedisConnection!.quit());
  }
  await closeResource("mongo", () => mongoose.disconnect());
  console.info(JSON.stringify({ event: "rollup_worker_shutdown_complete" }));
}

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));

async function scheduleRollups(): Promise<void> {
  await rollupQueue.upsertJobScheduler(
    "rollup:hourly",
    { pattern: "5 * * * *", tz: "UTC" },
    {
      name: ROLLUP_HOURLY_JOB,
      data: { kind: "hourly" },
    },
  );
  await rollupQueue.upsertJobScheduler(
    "rollup:daily",
    { pattern: "15 0 * * *", tz: "UTC" },
    {
      name: ROLLUP_DAILY_JOB,
      data: { kind: "daily" },
    },
  );
}

async function startWorker(): Promise<void> {
  mongoose.set("strictQuery", true);
  await mongoose.connect(env.DATABASE_URL);
  await detectMongoPercentileSupport();
  if (shuttingDown) return;
  await rollupQueue.waitUntilReady();
  if (shuttingDown) return;

  const startedAt = Date.now();
  const backfill = await backfillRollups();
  console.info(
    JSON.stringify({
      event: "rollup_backfill_completed",
      bucketsProcessed: backfill.bucketsProcessed,
      monitorsProcessed: backfill.monitorsProcessed,
      durationMs: Date.now() - startedAt,
    }),
  );
  if (shuttingDown) return;
  await scheduleRollups();

  workerRedisConnection = createRedisConnection();
  worker = new Worker<RollupJobData, void, string>(
    ROLLUP_QUEUE_NAME,
    processRollup,
    {
      connection: workerRedisConnection,
      concurrency: 1,
      lockDuration: 5 * 60 * 1000,
    },
  );
  worker.on("failed", (job, error) => {
    console.error(
      JSON.stringify({
        event: "rollup_job_failed",
        jobId: job?.id ?? null,
        kind: job?.data.kind ?? null,
        errorName: errorName(error),
      }),
    );
  });
  worker.on("error", (error) => logError("rollup_worker_error", error));
  await worker.waitUntilReady();
  if (!shuttingDown) {
    console.info(JSON.stringify({ event: "rollup_worker_started", concurrency: 1 }));
  }
}

void startWorker().catch(async (error: unknown) => {
  logError("rollup_worker_start_failed", error);
  process.exitCode = 1;
  await shutdown("startup_error");
});

