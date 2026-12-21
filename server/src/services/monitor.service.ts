import { Types } from "mongoose";
import { HttpError } from "../utils/httpError.js";
import { assertSafeUrl } from "../utils/ssrf.js";
import { Monitor, type MonitorDocument } from "../models/monitor.model.js";
import type {
  CreateMonitorInput,
  ListMonitorsQuery,
  UpdateMonitorInput,
} from "../validators/monitor.schema.js";
import {
  rescheduleMonitor,
  scheduleMonitor,
  unscheduleMonitor,
} from "./scheduler.service.js";
import { enqueueImmediateSslCheck } from "../queues/ssl.queue.js";

const USER_MONITOR_LIMIT = 10;

function toObjectId(id: string): Types.ObjectId {
  if (!/^[\da-f]{24}$/i.test(id) || !Types.ObjectId.isValid(id)) {
    throw new HttpError(400, "Invalid monitor id.");
  }
  return new Types.ObjectId(id);
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isBodyMethod(method: string): boolean {
  return method === "POST" || method === "PUT" || method === "PATCH";
}

function equalHeaders(
  current: Map<string, string>,
  updated: Record<string, string>,
): boolean {
  const currentEntries = [...current.entries()].sort(([left], [right]) =>
    left.localeCompare(right),
  );
  const updatedEntries = Object.entries(updated).sort(([left], [right]) =>
    left.localeCompare(right),
  );
  return JSON.stringify(currentEntries) === JSON.stringify(updatedEntries);
}

/**
 * Creates an owned monitor after validating its destination and per-user quota.
 */
export async function createMonitor(
  ownerId: string,
  input: CreateMonitorInput,
): Promise<MonitorDocument> {
  await assertSafeUrl(input.url);

  if (input.body !== undefined && !isBodyMethod(input.method ?? "GET")) {
    throw new HttpError(
      400,
      "A request body is only supported for POST, PUT, or PATCH.",
    );
  }

  const owner = new Types.ObjectId(ownerId);
  const existingCount = await Monitor.countDocuments({ owner });
  if (existingCount >= USER_MONITOR_LIMIT) {
    throw new HttpError(403, "The monitor limit of 10 has been reached.");
  }

  const monitor = await Monitor.create({
    owner,
    name: input.name,
    url: input.url,
    ssl: { enabled: input.sslCheck },
    sslWarnDays: input.sslWarnDays,
    ...(input.method === undefined ? {} : { method: input.method }),
    ...(input.headers === undefined ? {} : { headers: input.headers }),
    ...(input.body === undefined ? {} : { body: input.body }),
    ...(input.intervalSec === undefined
      ? {}
      : { intervalSec: input.intervalSec }),
    ...(input.timeoutMs === undefined ? {} : { timeoutMs: input.timeoutMs }),
    ...(input.expectedStatus === undefined
      ? {}
      : { expectedStatus: input.expectedStatus }),
    ...(input.assertions === undefined ? {} : { assertions: input.assertions }),
    ...(input.failureThreshold === undefined
      ? {}
      : { failureThreshold: input.failureThreshold }),
    ...(input.recoveryThreshold === undefined
      ? {}
      : { recoveryThreshold: input.recoveryThreshold }),
    ...(input.retryBeforeFail === undefined
      ? {}
      : { retryBeforeFail: input.retryBeforeFail }),
    ...(input.tags === undefined ? {} : { tags: input.tags }),
    ...(input.alertChannels === undefined
      ? {}
      : { alertChannels: input.alertChannels }),
  });
  await scheduleMonitor(monitor);
  if (monitor.ssl.enabled) await enqueueImmediateSslCheck(monitor.id);
  return monitor;
}

/**
 * Returns a paginated, owner-scoped monitor list without headers or request bodies.
 */
export async function listMonitors(ownerId: string, query: ListMonitorsQuery) {
  const filter = {
    owner: new Types.ObjectId(ownerId),
    ...(query.status === undefined ? {} : { status: query.status }),
    ...(query.tag === undefined ? {} : { tags: query.tag }),
    ...(query.search === undefined
      ? {}
      : {
          name: {
            $regex: escapeRegex(query.search),
            $options: "i",
          },
        }),
  };

  const sort: Record<string, 1 | -1> = {
    [query.sortBy]: query.order === "asc" ? 1 : -1,
  };
  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    Monitor.find(filter)
      .select("-headers -body")
      .sort(sort)
      .skip(skip)
      .limit(query.limit)
      .lean(),
    Monitor.countDocuments(filter),
  ]);

  return {
    items,
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

/**
 * Fetches one monitor only when it belongs to the requesting user.
 */
export async function getMonitor(
  ownerId: string,
  monitorId: string,
): Promise<MonitorDocument> {
  const _id = toObjectId(monitorId);
  const monitor = await Monitor.findOne({
    _id,
    owner: new Types.ObjectId(ownerId),
  });
  if (!monitor) throw new HttpError(404, "Monitor not found.");
  return monitor;
}

/**
 * Applies an owner-scoped partial update and reschedules changed check settings.
 */
export async function updateMonitor(
  ownerId: string,
  monitorId: string,
  updates: UpdateMonitorInput,
): Promise<{ monitor: MonitorDocument; sslDisabledForHttp: boolean }> {
  const _id = toObjectId(monitorId);
  const monitor = await Monitor.findOne({
    _id,
    owner: new Types.ObjectId(ownerId),
  });
  if (!monitor) throw new HttpError(404, "Monitor not found.");

  const nextMethod = updates.method ?? monitor.method;
  const nextUrl = updates.url ?? monitor.url;
  const urlChanged = updates.url !== undefined && updates.url !== monitor.url;
  const sslWasEnabled = monitor.ssl.enabled;
  const nextUrlIsHttps = new URL(nextUrl).protocol === "https:";
  if (updates.sslCheck === true && !nextUrlIsHttps) {
    throw new HttpError(400, "SSL checking can only be enabled for HTTPS URLs.");
  }
  if (updates.body !== undefined && !isBodyMethod(nextMethod)) {
    throw new HttpError(
      400,
      "A request body is only supported for POST, PUT, or PATCH.",
    );
  }
  if (updates.url !== undefined && updates.url !== monitor.url) {
    await assertSafeUrl(updates.url);
  }

  const needsReschedule =
    urlChanged ||
    (updates.method !== undefined && updates.method !== monitor.method) ||
    (updates.intervalSec !== undefined &&
      updates.intervalSec !== monitor.intervalSec) ||
    (updates.headers !== undefined &&
      !equalHeaders(monitor.headers, updates.headers)) ||
    (updates.body !== undefined && updates.body !== monitor.body);

  const { sslCheck, ...monitorUpdates } = updates;
  monitor.set(monitorUpdates);
  let sslDisabledForHttp = false;
  if (!nextUrlIsHttps && (sslCheck === true || monitor.ssl.enabled)) {
    sslDisabledForHttp = monitor.ssl.enabled;
    monitor.ssl.enabled = false;
  } else if (sslCheck !== undefined) {
    monitor.ssl.enabled = sslCheck;
  }
  if (!isBodyMethod(nextMethod) && monitor.body !== undefined) {
    monitor.set("body", undefined);
  }
  await monitor.save();

  if (needsReschedule) await rescheduleMonitor(monitor);
  if (
    monitor.ssl.enabled &&
    (!sslWasEnabled || urlChanged)
  ) {
    await enqueueImmediateSslCheck(monitor.id);
  }
  return { monitor, sslDisabledForHttp };
}

/**
 * Unschedules and deletes an owner-scoped monitor.
 */
export async function deleteMonitor(
  ownerId: string,
  monitorId: string,
): Promise<void> {
  const _id = toObjectId(monitorId);
  const monitor = await Monitor.findOne({
    _id,
    owner: new Types.ObjectId(ownerId),
  });
  if (!monitor) throw new HttpError(404, "Monitor not found.");

  await unscheduleMonitor(String(monitor._id));
  await Monitor.deleteOne({ _id: monitor._id, owner: monitor.owner });
}

/**
 * Pauses an owner-scoped monitor and removes its scheduled check.
 */
export async function pauseMonitor(
  ownerId: string,
  monitorId: string,
): Promise<MonitorDocument> {
  const _id = toObjectId(monitorId);
  const monitor = await Monitor.findOne({
    _id,
    owner: new Types.ObjectId(ownerId),
  });
  if (!monitor) throw new HttpError(404, "Monitor not found.");

  if (!monitor.isPaused) {
    monitor.isPaused = true;
    monitor.status = "paused";
    await monitor.save();
  }
  await unscheduleMonitor(String(monitor._id));
  return monitor;
}

/**
 * Resumes an owner-scoped monitor and schedules its next check.
 */
export async function resumeMonitor(
  ownerId: string,
  monitorId: string,
): Promise<MonitorDocument> {
  const _id = toObjectId(monitorId);
  const monitor = await Monitor.findOne({
    _id,
    owner: new Types.ObjectId(ownerId),
  });
  if (!monitor) throw new HttpError(404, "Monitor not found.");

  if (monitor.isPaused) {
    monitor.isPaused = false;
    monitor.status = "pending";
    monitor.consecutiveFailures = 0;
    monitor.consecutiveSuccesses = 0;
    await monitor.save();
  }
  await scheduleMonitor(monitor);
  return monitor;
}
