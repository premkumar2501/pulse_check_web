import { Types } from "mongoose";
import { checkQueue, CHECK_JOB_NAME } from "../queues/check.queue.js";
import type { CheckJobData } from "../queues/check.queue.js";
import { CheckResult } from "../models/checkResult.model.js";
import { Monitor } from "../models/monitor.model.js";
import { HttpError } from "../utils/httpError.js";
import { enforceInMemoryRateLimit } from "../utils/inMemoryRateLimiter.js";
import type { CheckHistoryQuery } from "../validators/checkResult.schema.js";

const historyProjection =
  "checkedAt success statusCode responseMs error failedAssertion attempt -_id";

/**
 * Confirms monitor ownership before any result read or manual check enqueue.
 */
async function getOwnedMonitor(
  ownerId: string,
  monitorId: string,
): Promise<{ _id: Types.ObjectId; isPaused: boolean }> {
  if (!Types.ObjectId.isValid(ownerId)) {
    throw new HttpError(401, "Authentication required.");
  }
  if (!Types.ObjectId.isValid(monitorId)) {
    throw new HttpError(400, "Invalid monitor id.");
  }

  const monitor = await Monitor.findOne({
    _id: new Types.ObjectId(monitorId),
    owner: new Types.ObjectId(ownerId),
  })
    .select("_id isPaused status")
    .lean();
  if (!monitor) throw new HttpError(404, "Monitor not found.");
  return {
    _id: monitor._id,
    isPaused: monitor.isPaused || monitor.status === "paused",
  };
}

/**
 * Lists a monitor's check history with only explicitly public result fields.
 */
async function listCheckResults(
  ownerId: string,
  monitorId: string,
  query: CheckHistoryQuery,
) {
  const monitor = await getOwnedMonitor(ownerId, monitorId);
  const checkedAt: { $gte?: Date; $lte?: Date } = {};
  if (query.from) checkedAt.$gte = query.from;
  if (query.to) checkedAt.$lte = query.to;

  const filter = {
    monitor: monitor._id,
    ...(query.success === undefined ? {} : { success: query.success }),
    ...(Object.keys(checkedAt).length > 0 ? { checkedAt } : {}),
  };
  const [items, total] = await Promise.all([
    CheckResult.find(filter)
      .select(historyProjection)
      .sort({ checkedAt: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .maxTimeMS(5000)
      .lean(),
    CheckResult.countDocuments(filter).maxTimeMS(5000),
  ]);

  return {
    items: items.map((item) => ({
      checkedAt: item.checkedAt,
      success: item.success,
      ...(item.statusCode === undefined ? {} : { statusCode: item.statusCode }),
      ...(item.responseMs === undefined ? {} : { responseMs: item.responseMs }),
      ...(item.error === undefined ? {} : { error: item.error }),
      ...(item.failedAssertion === undefined
        ? {}
        : { failedAssertion: item.failedAssertion }),
      attempt: item.attempt,
    })),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

/**
 * Enqueues a high-priority check without making a target request in the API.
 */
async function enqueueManualCheck(
  ownerId: string,
  monitorId: string,
): Promise<{ queued: true }> {
  const monitor = await getOwnedMonitor(ownerId, monitorId);
  if (monitor.isPaused) {
    throw new HttpError(
      409,
      "This monitor is paused and cannot be checked now.",
    );
  }

  const canonicalMonitorId = monitor._id.toString();
  enforceInMemoryRateLimit(
    `manual-check:${ownerId}:${canonicalMonitorId}`,
    1,
    10_000,
    Date.now(),
    "A manual check was already requested. Try again in 10 seconds.",
  );

  const timestamp = Date.now();
  const queueData: CheckJobData = { monitorId: canonicalMonitorId };
  // BullMQ rejects ':' in custom IDs, so use a safe equivalent of manual:<id>:<timestamp>.
  await checkQueue.add(CHECK_JOB_NAME, queueData, {
    jobId: `manual-${monitor._id.toString()}-${timestamp}`,
    priority: 1,
  });
  return { queued: true };
}

export default {
  getOwnedMonitor,
  listCheckResults,
  enqueueManualCheck,
};
