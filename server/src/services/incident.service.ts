import mongoose, { Types } from "mongoose";
import { CheckResult } from "../models/checkResult.model.js";
import { Incident, type IncidentDocument } from "../models/incident.model.js";
import { Monitor, type MonitorDocument } from "../models/monitor.model.js";
import { HttpError } from "../utils/httpError.js";
import { percentile } from "../utils/percentile.js";
import type {
  IncidentNoteInput,
  ListIncidentsQuery,
} from "../validators/incident.schema.js";
import { decideTransition } from "../utils/incident-policy.js";
import { maintenanceService } from "../services";
import {
  notifyIncidentOpened,
  notifyIncidentResolved,
} from "./notification.service.js";
import { CheckOutcome } from "../types/check.types.js";

const activeStatuses = ["open", "acknowledged"] as const;
const resolvedMessage =
  "Monitor recovered after consecutive successful checks.";

function toObjectId(id: string): Types.ObjectId {
  if (!/^[\da-f]{24}$/i.test(id) || !Types.ObjectId.isValid(id)) {
    throw new HttpError(400, "Invalid incident or monitor id.");
  }
  return new Types.ObjectId(id);
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    error instanceof mongoose.mongo.MongoServerError &&
    (error.code === 11000 || error.code === 11001)
  );
}

function incidentCause(outcome: CheckOutcome): string {
  if (outcome.error) return outcome.error;
  if (
    outcome.failedAssertion === "expectedStatus" &&
    outcome.statusCode !== undefined
  ) {
    return `HTTP ${outcome.statusCode}`;
  }
  if (outcome.failedAssertion) return outcome.failedAssertion;
  if (outcome.statusCode !== undefined) return `HTTP ${outcome.statusCode}`;
  return "UNKNOWN";
}

async function firstFailureAt(
  monitor: MonitorDocument,
  fallback: Date,
): Promise<Date> {
  const failureCount = monitor.consecutiveFailures;
  if (failureCount < 1) return fallback;

  const recentChecks = await CheckResult.find({ monitor: monitor._id })
    .select("checkedAt success -_id")
    .sort({ checkedAt: -1 })
    .limit(failureCount)
    .lean();
  if (
    recentChecks.length !== failureCount ||
    recentChecks.some((check) => check.success)
  ) {
    return fallback;
  }

  return recentChecks[recentChecks.length - 1]?.checkedAt ?? fallback;
}

async function getActiveIncident(
  monitor: MonitorDocument,
): Promise<IncidentDocument | null> {
  const byReference = monitor.activeIncident
    ? await Incident.findOne({
        _id: monitor.activeIncident,
        monitor: monitor._id,
        status: { $in: activeStatuses },
      })
    : null;
  if (byReference) return byReference;

  const incident = await Incident.findOne({
    monitor: monitor._id,
    status: { $in: activeStatuses },
  });
  if (!incident) {
    if (monitor.activeIncident) {
      const clearedMonitor = await Monitor.findOneAndUpdate(
        {
          _id: monitor._id,
          isPaused: false,
          activeIncident: monitor.activeIncident,
        },
        { $set: { activeIncident: null } },
        { returnDocument: "after" },
      );
      if (clearedMonitor) monitor.activeIncident = null;
    }
    return null;
  }
  if (monitor.isPaused) return incident;

  const attachedMonitor = await Monitor.findOneAndUpdate(
    {
      _id: monitor._id,
      isPaused: false,
      activeIncident: monitor.activeIncident ?? null,
    },
    {
      $set: { activeIncident: incident._id, status: "down" },
    },
    { returnDocument: "after" },
  );
  if (attachedMonitor) monitor.activeIncident = incident._id;
  return attachedMonitor ? incident : null;
}

async function openIncident(
  monitor: MonitorDocument,
  outcome: CheckOutcome,
): Promise<void> {
  const now = new Date();
  let incident: IncidentDocument;
  try {
    incident = await Incident.create({
      monitor: monitor._id,
      owner: monitor.owner,
      status: "open",
      cause: incidentCause(outcome),
      startedAt: await firstFailureAt(monitor, now),
      failedChecks: monitor.consecutiveFailures,
      timeline: [
        {
          at: now,
          type: "opened",
          message: `Incident opened after ${monitor.consecutiveFailures} consecutive failed checks (${incidentCause(outcome)}).`,
        },
      ],
    });
  } catch (error: unknown) {
    if (isDuplicateKeyError(error)) {
      console.info(
        JSON.stringify({
          event: "incident_already_open",
          monitorId: String(monitor._id),
        }),
      );
      return;
    }
    throw error;
  }

  const updatedMonitor = await Monitor.findOneAndUpdate(
    {
      _id: monitor._id,
      isPaused: false,
      activeIncident: null,
      consecutiveFailures: { $gte: monitor.failureThreshold },
    },
    {
      $set: { status: "down", activeIncident: incident._id },
    },
    { returnDocument: "after", runValidators: true },
  );
  if (!updatedMonitor) {
    const alreadyLinked = await Monitor.exists({
      _id: monitor._id,
      activeIncident: incident._id,
    });
    if (!alreadyLinked) {
      await Incident.deleteOne({ _id: incident._id, status: "open" });
    }
    return;
  }

  await notifyIncidentOpened(incident, updatedMonitor);
}

async function incrementIncidentFailures(
  incident: IncidentDocument,
): Promise<void> {
  await Incident.findOneAndUpdate(
    { _id: incident._id, status: { $in: activeStatuses } },
    { $inc: { failedChecks: 1 } },
  );
}

async function resolveIncident(
  monitor: MonitorDocument,
  incident: IncidentDocument,
): Promise<void> {
  const now = new Date();
  const resolvedIncident = await Incident.findOneAndUpdate(
    {
      _id: incident._id,
      monitor: monitor._id,
      status: { $in: activeStatuses },
    },
    {
      $set: {
        status: "resolved",
        resolvedAt: now,
        durationSec: Math.max(
          0,
          Math.floor((now.getTime() - incident.startedAt.getTime()) / 1000),
        ),
      },
      $push: {
        timeline: {
          at: now,
          type: "resolved",
          message: resolvedMessage,
        },
      },
    },
    { returnDocument: "after", runValidators: true },
  );
  if (!resolvedIncident) return;

  const updatedMonitor = await Monitor.findOneAndUpdate(
    {
      _id: monitor._id,
      isPaused: false,
      activeIncident: incident._id,
      consecutiveSuccesses: { $gte: monitor.recoveryThreshold },
    },
    { $set: { status: "up", activeIncident: null } },
    { returnDocument: "after", runValidators: true },
  );
  if (!updatedMonitor) return;

  await notifyIncidentResolved(resolvedIncident, updatedMonitor);
}

/**
 * Applies an idempotent incident transition after the monitor counters update.
 * Errors are logged and swallowed so incident handling cannot fail a check job.
 */
async function onCheckCompleted(
  monitor: MonitorDocument,
  outcome: CheckOutcome,
): Promise<void> {
  try {
    if (monitor.isPaused) return;
    if (await maintenanceService.isMonitorInMaintenance(monitor._id)) return;

    const activeIncident = await getActiveIncident(monitor);
    if (activeIncident && monitor.status !== "down") {
      const restoredMonitor = await Monitor.findOneAndUpdate(
        {
          _id: monitor._id,
          isPaused: false,
          activeIncident: activeIncident._id,
        },
        { $set: { status: "down" } },
        { runValidators: true, returnDocument: "after" },
      );
      if (!restoredMonitor) return;
      monitor.status = "down";
    }
    const transition = decideTransition({
      hasActiveIncident: activeIncident !== null,
      consecutiveFailures: monitor.consecutiveFailures,
      consecutiveSuccesses: monitor.consecutiveSuccesses,
      failureThreshold: monitor.failureThreshold,
      recoveryThreshold: monitor.recoveryThreshold,
      isPaused: monitor.isPaused,
    });

    if (transition === "OPEN") {
      await openIncident(monitor, outcome);
      return;
    }
    if (transition === "INCREMENT" && activeIncident) {
      if (!outcome.success) await incrementIncidentFailures(activeIncident);
      return;
    }
    if (transition === "RESOLVE" && activeIncident) {
      if (outcome.success) await resolveIncident(monitor, activeIncident);
      return;
    }

    if (
      outcome.success &&
      !activeIncident &&
      ["pending", "down"].includes(monitor.status)
    ) {
      await Monitor.findOneAndUpdate(
        {
          _id: monitor._id,
          isPaused: false,
          activeIncident: null,
          status: { $in: ["pending", "down"] },
        },
        { $set: { status: "up" } },
        { runValidators: true },
      );
    }
  } catch (error: unknown) {
    console.error(
      JSON.stringify({
        event: "incident_check_handling_failed",
        monitorId: String(monitor._id),
        errorName: error instanceof Error ? error.name : "UnknownError",
        errorMessage: error instanceof Error ? error.message : "Unknown error",
      }),
    );
  }
}

/**
 * Lists incidents owned by a user, with status, monitor, and date filters.
 */
async function listIncidents(ownerId: string, query: ListIncidentsQuery) {
  const startedAt: { $gte?: Date; $lte?: Date } = {};
  if (query.from) startedAt.$gte = query.from;
  if (query.to) startedAt.$lte = query.to;
  const filter = {
    owner: toObjectId(ownerId),
    ...(query.status === undefined ? {} : { status: query.status }),
    ...(query.monitorId === undefined
      ? {}
      : { monitor: toObjectId(query.monitorId) }),
    ...(Object.keys(startedAt).length > 0 ? { startedAt } : {}),
  };
  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    Incident.find(filter)
      .populate({ path: "monitor", select: "name url" })
      .sort({ startedAt: -1 })
      .skip(skip)
      .limit(query.limit)
      .lean(),
    Incident.countDocuments(filter),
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
 * Returns one incident and its complete timeline only to its owner.
 */
async function getIncident(ownerId: string, incidentId: string) {
  const incident = await Incident.findOne({
    _id: toObjectId(incidentId),
    owner: toObjectId(ownerId),
  })
    .populate({ path: "monitor", select: "name url" })
    .lean();
  if (!incident) throw new HttpError(404, "Incident not found.");
  return incident;
}

/**
 * Acknowledges an open incident and records who acknowledged it.
 */
async function acknowledgeIncident(ownerId: string, incidentId: string) {
  const incidentObjectId = toObjectId(incidentId);
  const ownerObjectId = toObjectId(ownerId);
  const now = new Date();
  const incident = await Incident.findOneAndUpdate(
    {
      _id: incidentObjectId,
      owner: ownerObjectId,
      status: "open",
    },
    {
      $set: {
        status: "acknowledged",
        acknowledgedAt: now,
        acknowledgedBy: ownerObjectId,
      },
      $push: {
        timeline: {
          at: now,
          type: "acknowledged",
          message: "Incident acknowledged.",
          by: ownerObjectId,
        },
      },
    },
    { returnDocument: "after", runValidators: true },
  );
  if (incident) return incident;

  const existing = await Incident.exists({
    _id: incidentObjectId,
    owner: ownerObjectId,
  });
  if (!existing) throw new HttpError(404, "Incident not found.");
  throw new HttpError(409, "Only open incidents can be acknowledged.");
}

/**
 * Adds a note to an active incident owned by the requesting user.
 */
async function addIncidentNote(
  ownerId: string,
  incidentId: string,
  input: IncidentNoteInput,
) {
  const incidentObjectId = toObjectId(incidentId);
  const ownerObjectId = toObjectId(ownerId);
  const incident = await Incident.findOneAndUpdate(
    {
      _id: incidentObjectId,
      owner: ownerObjectId,
      status: { $in: activeStatuses },
    },
    {
      $push: {
        timeline: {
          at: new Date(),
          type: "note",
          message: input.message,
          by: ownerObjectId,
        },
      },
    },
    { returnDocument: "after", runValidators: true },
  );
  if (incident) return incident;

  const existing = await Incident.exists({
    _id: incidentObjectId,
    owner: ownerObjectId,
  });
  if (!existing) throw new HttpError(404, "Incident not found.");
  throw new HttpError(409, "Resolved incidents cannot receive notes.");
}

/**
 * Lists a user's incidents for an owned monitor.
 */
async function listMonitorIncidents(
  ownerId: string,
  monitorId: string,
  query: Pick<ListIncidentsQuery, "page" | "limit" | "status" | "from" | "to">,
) {
  const ownerObjectId = toObjectId(ownerId);
  const monitorObjectId = toObjectId(monitorId);
  const monitorExists = await Monitor.exists({
    _id: monitorObjectId,
    owner: ownerObjectId,
  });
  if (!monitorExists) throw new HttpError(404, "Monitor not found.");

  const startedAt: { $gte?: Date; $lte?: Date } = {};
  if (query.from) startedAt.$gte = query.from;
  if (query.to) startedAt.$lte = query.to;
  const filter = {
    owner: ownerObjectId,
    monitor: monitorObjectId,
    ...(query.status === undefined ? {} : { status: query.status }),
    ...(Object.keys(startedAt).length > 0 ? { startedAt } : {}),
  };
  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    Incident.find(filter)
      .populate({ path: "monitor", select: "name url" })
      .sort({ startedAt: -1 })
      .skip(skip)
      .limit(query.limit)
      .lean(),
    Incident.countDocuments(filter),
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
 * Returns dashboard incident counts and average resolved duration for 30 days.
 */
async function getIncidentSummary(ownerId: string) {
  const resolvedWithin30Days = {
    $and: [
      { $eq: ["$status", "resolved"] },
      {
        $gte: ["$resolvedAt", new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)],
      },
    ],
  };
  const [summary] = await Incident.aggregate<{
    open: number;
    acknowledged: number;
    resolvedLast30d: number;
    avgDurationSecLast30d: number | null;
  }>([
    { $match: { owner: toObjectId(ownerId) } },
    {
      $group: {
        _id: null,
        open: {
          $sum: { $cond: [{ $eq: ["$status", "open"] }, 1, 0] },
        },
        acknowledged: {
          $sum: { $cond: [{ $eq: ["$status", "acknowledged"] }, 1, 0] },
        },
        resolvedLast30d: {
          $sum: { $cond: [resolvedWithin30Days, 1, 0] },
        },
        avgDurationSecLast30d: {
          $avg: {
            $cond: [resolvedWithin30Days, "$durationSec", null],
          },
        },
      },
    },
    { $project: { _id: 0 } },
  ]);

  return {
    open: summary?.open ?? 0,
    acknowledged: summary?.acknowledged ?? 0,
    resolvedLast30d: summary?.resolvedLast30d ?? 0,
    avgDurationSecLast30d: summary?.avgDurationSecLast30d ?? 0,
  };
}

/**
 * Resolves all active incidents when their monitor is being deleted.
 */
async function handleMonitorDeleted(monitorId: string): Promise<void> {
  const monitorObjectId = toObjectId(monitorId);
  const activeIncidents = await Incident.find({
    monitor: monitorObjectId,
    status: { $in: activeStatuses },
  })
    .select("_id startedAt")
    .lean();

  for (const incident of activeIncidents) {
    const now = new Date();
    await Incident.findOneAndUpdate(
      {
        _id: incident._id,
        status: { $in: activeStatuses },
      },
      {
        $set: {
          status: "resolved",
          resolvedAt: now,
          durationSec: Math.max(
            0,
            Math.floor((now.getTime() - incident.startedAt.getTime()) / 1000),
          ),
        },
        $push: {
          timeline: {
            at: now,
            type: "resolved",
            message: "Monitor deleted; incident closed.",
          },
        },
      },
      { runValidators: true },
    );
  }
}

export default {
  onCheckCompleted,
  listIncidents,
  getIncident,
  acknowledgeIncident,
  addIncidentNote,
  listMonitorIncidents,
  getIncidentSummary,
  handleMonitorDeleted,
};
