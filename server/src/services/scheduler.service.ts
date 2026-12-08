import type { JobSchedulerJson } from "bullmq";
import type { MonitorDocument } from "../models/monitor.model.js";
import {
  checkQueue,
  CHECK_JOB_NAME,
  type CheckJobData,
} from "../queues/check.queue.js";
import { Monitor } from "../models/monitor.model.js";

const SCHEDULER_PREFIX = "monitor:";
const IMMEDIATE_JOB_PREFIX = "monitor-immediate-";
const SCHEDULER_PAGE_SIZE = 100;

function monitorIdFromScheduler(
  scheduler: JobSchedulerJson<CheckJobData>,
): string | undefined {
  if (scheduler.id?.startsWith(SCHEDULER_PREFIX)) {
    return scheduler.id.slice(SCHEDULER_PREFIX.length);
  }

  const keyIndex = scheduler.key?.lastIndexOf(SCHEDULER_PREFIX) ?? -1;
  return keyIndex >= 0
    ? scheduler.key?.slice(keyIndex + SCHEDULER_PREFIX.length)
    : undefined;
}

async function removeImmediateJob(monitorId: string): Promise<void> {
  const jobId = `${IMMEDIATE_JOB_PREFIX}${monitorId}`;
  const job = await checkQueue.getJob(jobId);
  if (!job) return;

  const state = await job.getState();
  if (state !== "active") await job.remove();
}

async function addImmediateJob(monitorId: string): Promise<void> {
  const jobId = `${IMMEDIATE_JOB_PREFIX}${monitorId}`;
  const existingJob = await checkQueue.getJob(jobId);
  if (existingJob) {
    if (await existingJob.getState() === "active") return;
    await existingJob.remove();
  }

  await checkQueue.add(
    CHECK_JOB_NAME,
    { monitorId } satisfies CheckJobData,
    { jobId },
  );
}

/**
 * Enqueues or replaces the immediate check for an active monitor.
 */
export async function enqueueImmediateCheck(monitorId: string): Promise<void> {
  await addImmediateJob(monitorId);
}

/**
 * Creates a repeatable schedule and an immediate first check for a monitor.
 */
export async function scheduleMonitor(monitor: MonitorDocument): Promise<void> {
  const monitorId = monitor.id;
  if (monitor.isPaused) {
    await unscheduleMonitor(monitorId);
    return;
  }

  const intervalMs = monitor.intervalSec * 1000;
  const jitterMs = Math.floor(Math.random() * (intervalMs * 0.1 + 1));
  await checkQueue.upsertJobScheduler(
    `${SCHEDULER_PREFIX}${monitorId}`,
    { every: intervalMs, offset: jitterMs },
    {
      name: CHECK_JOB_NAME,
      data: { monitorId } satisfies CheckJobData,
    },
  );
  await addImmediateJob(monitorId);
}

/**
 * Replaces a monitor's repeat schedule, leaving paused monitors unscheduled.
 */
export async function rescheduleMonitor(
  monitor: MonitorDocument,
): Promise<void> {
  await unscheduleMonitor(monitor.id);
  if (!monitor.isPaused) await scheduleMonitor(monitor);
}

/**
 * Removes a monitor's repeat schedule and its pending immediate check.
 */
export async function unscheduleMonitor(monitorId: string): Promise<void> {
  await checkQueue.removeJobScheduler(`${SCHEDULER_PREFIX}${monitorId}`);
  await removeImmediateJob(monitorId);
}

/**
 * Reconciles Redis schedules with all active monitors in MongoDB.
 */
export async function syncAllSchedules(): Promise<void> {
  const activeMonitorIds = new Set<string>();
  const cursor = Monitor.find({ isPaused: false }).cursor();

  for await (const monitor of cursor) {
    const monitorId = monitor.id;
    activeMonitorIds.add(monitorId);
    await scheduleMonitor(monitor);
  }

  const staleSchedulerMonitorIds = new Set<string>();
  const schedulerCount = await checkQueue.getJobSchedulersCount();
  for (
    let start = 0;
    start < schedulerCount;
    start += SCHEDULER_PAGE_SIZE
  ) {
    const schedulers = await checkQueue.getJobSchedulers(
      start,
      Math.min(start + SCHEDULER_PAGE_SIZE - 1, schedulerCount - 1),
      true,
    );
    for (const scheduler of schedulers) {
      const monitorId = monitorIdFromScheduler(scheduler);
      if (monitorId && !activeMonitorIds.has(monitorId)) {
        staleSchedulerMonitorIds.add(monitorId);
      }
    }
  }

  for (const monitorId of staleSchedulerMonitorIds) {
    await unscheduleMonitor(monitorId);
  }

  const staleJobIds = new Set<string>();
  for (let start = 0; ; start += SCHEDULER_PAGE_SIZE) {
    const jobs = await checkQueue.getJobs(
      ["waiting", "delayed"],
      start,
      start + SCHEDULER_PAGE_SIZE - 1,
      true,
    );
    if (jobs.length === 0) break;

    for (const job of jobs) {
      if (!activeMonitorIds.has(job.data.monitorId) && job.id) {
        staleJobIds.add(job.id);
      }
    }
    if (jobs.length < SCHEDULER_PAGE_SIZE) break;
  }
  await Promise.all(
    Array.from(staleJobIds, (jobId) => checkQueue.remove(jobId)),
  );
}
