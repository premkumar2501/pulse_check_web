import { Worker, type Job } from "bullmq";
import mongoose from "mongoose";
import { env } from "../config/env.js";
import { createRedisConnection } from "../config/redis.js";
import { CheckResult } from "../models/checkResult.model.js";
import { Monitor } from "../models/monitor.model.js";
import {
  checkQueue,
  checkQueueRedisConnection,
  CHECK_JOB_NAME,
  CHECK_QUEUE_NAME,
  type CheckJobData,
} from "../queues/check.queue.js";
import { runCheck } from "../services/check.service.js";
import { onCheckCompleted } from "../services/incident.service.js";
import { syncAllSchedules, unscheduleMonitor } from "../services/scheduler.service.js";
import type Redis from "ioredis";

let worker: Worker<CheckJobData, void, typeof CHECK_JOB_NAME> | undefined;
let workerRedisConnection: Redis | undefined;
let shuttingDown = false;

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : "UnknownError";
}

function logError(event: string, error: unknown): void {
  console.error(JSON.stringify({ event, errorName: errorName(error) }));
}

async function processCheck(
  job: Job<CheckJobData, void, typeof CHECK_JOB_NAME>,
): Promise<void> {
  const { monitorId } = job.data;
  const monitor = await Monitor.findById(monitorId);
  if (!monitor || monitor.isPaused) {
    await unscheduleMonitor(monitorId);
    return;
  }

  const outcome = await runCheck(monitor);
  const checkedAt = new Date();
  await CheckResult.create({
    checkedAt,
    monitor: monitor._id,
    success: outcome.success,
    ...(outcome.statusCode === undefined
      ? {}
      : { statusCode: outcome.statusCode }),
    responseMs: outcome.responseMs,
    timings: outcome.timings,
    ...(outcome.error === undefined ? {} : { error: outcome.error }),
    ...(outcome.failedAssertion === undefined
      ? {}
      : { failedAssertion: outcome.failedAssertion }),
    attempt: outcome.attempt,
  });

  const nextCheckAt = new Date(
    checkedAt.getTime() + monitor.intervalSec * 1000,
  );
  const update = outcome.success
    ? {
        $set: {
          lastCheckedAt: checkedAt,
          lastResponseMs: outcome.responseMs,
          nextCheckAt,
          consecutiveFailures: 0,
        },
        $inc: { consecutiveSuccesses: 1 },
      }
    : {
        $set: {
          lastCheckedAt: checkedAt,
          lastResponseMs: outcome.responseMs,
          nextCheckAt,
          consecutiveSuccesses: 0,
        },
        $inc: { consecutiveFailures: 1 },
      };

  const updatedMonitor = await Monitor.findOneAndUpdate(
    { _id: monitor._id, isPaused: false },
    update,
    { runValidators: true, returnDocument: "after" },
  );
  if (updatedMonitor) await onCheckCompleted(updatedMonitor, outcome);

  console.info(
    JSON.stringify({
      event: "monitor_check_completed",
      jobId: job.id ?? null,
      monitorId,
      success: outcome.success,
      responseMs: outcome.responseMs,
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
    logError(`worker_shutdown_${label}_failed`, error);
  }
}

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.info(JSON.stringify({ event: "worker_shutdown_started", signal }));

  if (worker) await closeResource("worker", () => worker!.close());
  await closeResource("queue", () => checkQueue.close());

  if (
    checkQueueRedisConnection.status !== "end" &&
    checkQueueRedisConnection.status !== "close"
  ) {
    await closeResource("queue_redis", () => checkQueueRedisConnection.quit());
  }
  if (
    workerRedisConnection &&
    workerRedisConnection.status !== "end" &&
    workerRedisConnection.status !== "close"
  ) {
    await closeResource("worker_redis", () => workerRedisConnection!.quit());
  }
  await closeResource("mongo", () => mongoose.disconnect());
  console.info(JSON.stringify({ event: "worker_shutdown_complete" }));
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
  console.info(JSON.stringify({ event: "worker_mongo_connected" }));
  if (shuttingDown) return;
  await checkQueue.waitUntilReady();
  if (shuttingDown) return;
  await syncAllSchedules();
  if (shuttingDown) return;

  workerRedisConnection = createRedisConnection();
  worker = new Worker<CheckJobData, void, typeof CHECK_JOB_NAME>(
    CHECK_QUEUE_NAME,
    processCheck,
    {
      connection: workerRedisConnection,
      concurrency: env.WORKER_CONCURRENCY,
      lockDuration: 90_000,
    },
  );

  worker.on("failed", (job, error) => {
    console.error(
      JSON.stringify({
        event: "monitor_check_job_failed",
        jobId: job?.id ?? null,
        monitorId: job?.data.monitorId ?? null,
        errorName: errorName(error),
      }),
    );
  });
  worker.on("error", (error) => logError("monitor_check_worker_error", error));
  await worker.waitUntilReady();
  if (shuttingDown) return;
  console.info(
    JSON.stringify({
      event: "monitor_check_worker_started",
      concurrency: env.WORKER_CONCURRENCY,
    }),
  );
}

void startWorker().catch(async (error: unknown) => {
  logError("monitor_check_worker_start_failed", error);
  process.exitCode = 1;
  await shutdown("startup_error");
});
