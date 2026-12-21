import { Worker, type Job } from "bullmq";
import mongoose from "mongoose";
import { env } from "../config/env.js";
import { createRedisConnection } from "../config/redis.js";
import { logger } from "../config/logger.js";
import { CheckResult } from "../models/checkResult.model.js";
import { Monitor } from "../models/monitor.model.js";
import {
  MAINTENANCE_QUEUE_NAME,
  MAINTENANCE_TICK_JOB_NAME,
  maintenanceQueue,
  maintenanceQueueRedisConnection,
  type MaintenanceTickJobData,
} from "../queues/maintenance.queue.js";
import {
  checkQueue,
  checkQueueRedisConnection,
  CHECK_JOB_NAME,
  CHECK_QUEUE_NAME,
  type CheckJobData,
} from "../queues/check.queue.js";
import { checkService } from "../services";
import { incidentService } from "../services";
import { maintenanceService } from "../services";
import {
  syncAllSchedules,
  unscheduleMonitor,
} from "../services/scheduler.service.js";
import type Redis from "ioredis";

let worker: Worker<CheckJobData, void, typeof CHECK_JOB_NAME> | undefined;
let maintenanceWorker:
  | Worker<MaintenanceTickJobData, void, typeof MAINTENANCE_TICK_JOB_NAME>
  | undefined;
let workerRedisConnection: Redis | undefined;
let maintenanceWorkerRedisConnection: Redis | undefined;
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

  if (
    await maintenanceService.isMonitorInMaintenance(monitor._id, new Date())
  ) {
    logger.debug(
      {
        event: "monitor_check_skipped_maintenance",
        jobId: job.id ?? null,
        monitorId,
      },
      "Skipped monitor check during maintenance.",
    );
    console.log("Maintain skipped")
    return;
  }

  const checkedAt = new Date();
  const outcome = await checkService.runCheck(monitor);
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
  if (updatedMonitor)
    await incidentService.onCheckCompleted(updatedMonitor, outcome);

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

async function processMaintenanceTick(
  _job: Job<MaintenanceTickJobData, void, typeof MAINTENANCE_TICK_JOB_NAME>,
): Promise<void> {
  const now = new Date();
  try {
    const previousRunAt = await maintenanceService.getMaintenanceTickCursor();
    const result = await maintenanceService.runMaintenanceTick(
      now,
      previousRunAt,
    );
    if (result.success) await maintenanceService.saveMaintenanceTickCursor(now);
    logger.info(
      {
        event: "maintenance_tick_completed",
        success: result.success,
        activeWindows: result.activeWindows,
        activatedMonitors: result.activatedMonitors,
        endedWindows: result.endedWindows,
        resetMonitors: result.resetMonitors,
        queuedChecks: result.queuedChecks,
      },
      "Maintenance reconciliation tick completed.",
    );
  } catch (error: unknown) {
    logger.error(
      {
        event: "maintenance_tick_failed",
        errorName: errorName(error),
        errorMessage: error instanceof Error ? error.message : "Unknown error",
      },
      "Maintenance reconciliation tick failed.",
    );
  }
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
  if (maintenanceWorker) {
    await closeResource("maintenance_worker", () => maintenanceWorker!.close());
  }
  await closeResource("queue", () => checkQueue.close());
  await closeResource("maintenance_queue", () => maintenanceQueue.close());

  if (
    checkQueueRedisConnection.status !== "end" &&
    checkQueueRedisConnection.status !== "close"
  ) {
    await closeResource("queue_redis", () => checkQueueRedisConnection.quit());
  }
  if (
    maintenanceQueueRedisConnection.status !== "end" &&
    maintenanceQueueRedisConnection.status !== "close"
  ) {
    await closeResource("maintenance_queue_redis", () =>
      maintenanceQueueRedisConnection.quit(),
    );
  }
  if (
    workerRedisConnection &&
    workerRedisConnection.status !== "end" &&
    workerRedisConnection.status !== "close"
  ) {
    await closeResource("worker_redis", () => workerRedisConnection!.quit());
  }
  if (
    maintenanceWorkerRedisConnection &&
    maintenanceWorkerRedisConnection.status !== "end" &&
    maintenanceWorkerRedisConnection.status !== "close"
  ) {
    await closeResource("maintenance_worker_redis", () =>
      maintenanceWorkerRedisConnection!.quit(),
    );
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
  await maintenanceQueue.waitUntilReady();
  if (shuttingDown) return;
  await syncAllSchedules();
  if (shuttingDown) return;
  await maintenanceQueue.setGlobalConcurrency(1);
  await maintenanceQueue.upsertJobScheduler(
    MAINTENANCE_TICK_JOB_NAME,
    { every: 60_000 },
    {
      name: MAINTENANCE_TICK_JOB_NAME,
      data: { kind: "tick" } satisfies MaintenanceTickJobData,
    },
  );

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
  maintenanceWorkerRedisConnection = createRedisConnection();
  maintenanceWorker = new Worker<
    MaintenanceTickJobData,
    void,
    typeof MAINTENANCE_TICK_JOB_NAME
  >(MAINTENANCE_QUEUE_NAME, processMaintenanceTick, {
    connection: maintenanceWorkerRedisConnection,
    concurrency: 1,
    lockDuration: 90_000,
  });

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
  maintenanceWorker.on("failed", (job, error) => {
    logger.error(
      {
        event: "maintenance_tick_job_failed",
        jobId: job?.id ?? null,
        errorName: errorName(error),
      },
      "Maintenance tick job failed.",
    );
  });
  maintenanceWorker.on("error", (error) =>
    logError("maintenance_worker_error", error),
  );
  await worker.waitUntilReady();
  await maintenanceWorker.waitUntilReady();
  if (shuttingDown) return;
  console.info(
    JSON.stringify({
      event: "monitor_check_worker_started",
      concurrency: env.WORKER_CONCURRENCY,
      maintenanceConcurrency: 1,
    }),
  );
}

void startWorker().catch(async (error: unknown) => {
  logError("monitor_check_worker_start_failed", error);
  process.exitCode = 1;
  await shutdown("startup_error");
});
