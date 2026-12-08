import { Types } from "mongoose";
import { maintenanceQueueRedisConnection } from "../queues/maintenance.queue.js";
import { MaintenanceWindow } from "../models/maintenanceWindow.model.js";
import { Monitor } from "../models/monitor.model.js";
import { HttpError } from "../utils/httpError.js";
import { canEditWindow, getWindowStatus } from "../utils/intervals.js";
import { invalidatePublicStatusCacheForMonitors } from "./statusPage.service.js";
import { enqueueImmediateCheck } from "./scheduler.service.js";
import type {
  CreateMaintenanceWindowInput,
  ListMaintenanceWindowsQuery,
  UpdateMaintenanceWindowInput,
} from "../validators/maintenanceWindow.schema.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DURATION_MS = 7 * DAY_MS;
const MAX_WINDOW_COUNT = 20;
const MAINTENANCE_CACHE_TTL_MS = 30_000;
const MAINTENANCE_CACHE_MAX_ENTRIES = 5_000;

interface MaintenanceCacheEntry {
  expiresAt: number;
  inMaintenance: boolean;
}

interface PopulatedMonitor {
  _id: Types.ObjectId;
  name: string;
}

interface WindowViewSource {
  _id: Types.ObjectId;
  title: string;
  description?: string | null;
  monitors: (PopulatedMonitor | null)[];
  startsAt: Date;
  endsAt: Date;
  suppressAlerts: boolean;
  endedEarlyAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface MaintenanceTickResult {
  success: boolean;
  activeWindows: number;
  activatedMonitors: number;
  endedWindows: number;
  resetMonitors: number;
  queuedChecks: number;
}

const maintenanceCache = new Map<string, MaintenanceCacheEntry>();

function toObjectId(id: string, label: string): Types.ObjectId {
  if (!/^[\da-f]{24}$/i.test(id) || !Types.ObjectId.isValid(id)) {
    throw new HttpError(400, `Invalid ${label} id.`);
  }
  return new Types.ObjectId(id);
}

function ownerObjectId(ownerId: string): Types.ObjectId {
  return toObjectId(ownerId, "owner");
}

function addUtcYear(value: Date): Date {
  const result = new Date(value);
  result.setUTCFullYear(result.getUTCFullYear() + 1);
  return result;
}

function addUniqueIds(
  target: Map<string, Types.ObjectId>,
  ids: readonly Types.ObjectId[],
): void {
  for (const id of ids) target.set(id.toString(), id);
}

function toWindowView(
  window: WindowViewSource,
  now: Date,
) {
  return {
    _id: window._id,
    title: window.title,
    ...(typeof window.description !== "string"
      ? {}
      : { description: window.description }),
    monitors: window.monitors.flatMap((monitor) =>
      monitor ? [{ _id: monitor._id, name: monitor.name }] : [],
    ),
    startsAt: window.startsAt,
    endsAt: window.endsAt,
    suppressAlerts: window.suppressAlerts,
    ...(window.endedEarlyAt instanceof Date
      ? { endedEarlyAt: window.endedEarlyAt }
      : {}),
    status: getWindowStatus(window, now),
    createdAt: window.createdAt,
    updatedAt: window.updatedAt,
  };
}

function invalidateMaintenanceAnswers(
  monitorIds: readonly Types.ObjectId[],
): void {
  for (const id of monitorIds) maintenanceCache.delete(id.toString());
}

async function invalidateMonitorCaches(
  monitorIds: readonly Types.ObjectId[],
): Promise<void> {
  invalidateMaintenanceAnswers(monitorIds);
  if (monitorIds.length > 0) {
    await invalidatePublicStatusCacheForMonitors(monitorIds);
  }
}

function readMaintenanceCache(
  monitorId: string,
  nowMs: number,
): MaintenanceCacheEntry | undefined {
  const entry = maintenanceCache.get(monitorId);
  if (!entry) return undefined;
  if (entry.expiresAt <= nowMs) {
    maintenanceCache.delete(monitorId);
    return undefined;
  }
  maintenanceCache.delete(monitorId);
  maintenanceCache.set(monitorId, entry);
  return entry;
}

function writeMaintenanceCache(
  monitorId: string,
  entry: MaintenanceCacheEntry,
): void {
  maintenanceCache.delete(monitorId);
  maintenanceCache.set(monitorId, entry);
  if (maintenanceCache.size > MAINTENANCE_CACHE_MAX_ENTRIES) {
    const oldest = maintenanceCache.keys().next().value;
    if (oldest !== undefined) maintenanceCache.delete(oldest);
  }
}

async function assertOwnedMonitors(
  owner: Types.ObjectId,
  monitorIds: readonly string[],
): Promise<Types.ObjectId[]> {
  const ids = monitorIds.map((id) => toObjectId(id, "monitor"));
  const owned = await Monitor.find({ owner, _id: { $in: ids } })
    .select("_id")
    .maxTimeMS(5000)
    .lean();
  if (owned.length !== ids.length) {
    throw new HttpError(404, "One or more monitors were not found.");
  }
  return ids;
}

async function countLiveWindows(
  owner: Types.ObjectId,
  now: Date,
): Promise<number> {
  return MaintenanceWindow.countDocuments({
    owner,
    endsAt: { $gt: now },
  }).maxTimeMS(5000);
}

function assertValidWindowDates(
  startsAt: Date,
  endsAt: Date,
  now: Date,
): void {
  if (endsAt <= startsAt) {
    throw new HttpError(400, "endsAt must be after startsAt.");
  }
  if (endsAt.getTime() - startsAt.getTime() > MAX_DURATION_MS) {
    throw new HttpError(400, "A maintenance window cannot exceed 7 days.");
  }
  if (startsAt > addUtcYear(now)) {
    throw new HttpError(400, "startsAt cannot be more than 1 year ahead.");
  }
  if (endsAt <= now) {
    throw new HttpError(400, "A maintenance window cannot end in the past.");
  }
}

async function populatedWindow(
  owner: Types.ObjectId,
  windowId: Types.ObjectId,
  now: Date,
) {
  const window = await MaintenanceWindow.findOne({ _id: windowId, owner })
    .select(
      "_id title description monitors startsAt endsAt suppressAlerts endedEarlyAt createdAt updatedAt",
    )
    .populate<{ monitors: (PopulatedMonitor | null)[] }>({
      path: "monitors",
      select: "_id name",
    })
    .maxTimeMS(5000)
    .lean();
  return window ? toWindowView(window, now) : null;
}

async function reconcileEndedMonitors(
  monitorIds: readonly Types.ObjectId[],
  now: Date,
): Promise<{ resetMonitors: number; queuedChecks: number }> {
  const uniqueIds = new Map<string, Types.ObjectId>();
  addUniqueIds(uniqueIds, monitorIds);
  if (uniqueIds.size === 0) return { resetMonitors: 0, queuedChecks: 0 };

  const ids = [...uniqueIds.values()];
  const activeWindows = await MaintenanceWindow.find({
    monitors: { $in: ids },
    startsAt: { $lte: now },
    endsAt: { $gt: now },
  })
    .select("monitors -_id")
    .maxTimeMS(5000)
    .lean();
  const activeMonitorIds = new Set(
    activeWindows.flatMap((window) => window.monitors.map(String)),
  );
  const eligibleIds = ids.filter((id) => !activeMonitorIds.has(id.toString()));
  if (eligibleIds.length === 0) return { resetMonitors: 0, queuedChecks: 0 };

  const filter = {
    _id: { $in: eligibleIds },
    isPaused: false,
  };
  const monitors = await Monitor.find(filter)
    .select("_id")
    .maxTimeMS(5000)
    .lean();
  if (monitors.length === 0) return { resetMonitors: 0, queuedChecks: 0 };

  const updateOperations = monitors.map((monitor) => ({
    updateOne: {
      filter: {
        _id: monitor._id,
        isPaused: false,
      },
      update: {
        $set: {
          status: "pending" as const,
          consecutiveFailures: 0,
          consecutiveSuccesses: 0,
        },
      },
    },
  }));
  const result = await Monitor.bulkWrite(updateOperations, { ordered: false });
  const resetIds = monitors.map((monitor) => monitor._id);
  await invalidateMonitorCaches(resetIds);
  await Promise.all(resetIds.map((id) => enqueueImmediateCheck(id.toString())));
  return {
    resetMonitors: result.modifiedCount,
    queuedChecks: resetIds.length,
  };
}

/**
 * Returns whether a monitor has an active maintenance window, using a bounded
 * in-process LRU. Other API/worker instances can retain stale answers for up
 * to 30 seconds; mutations invalidate the local cache immediately.
 */
export async function isMonitorInMaintenance(
  monitorId: string | Types.ObjectId,
  now = new Date(),
): Promise<boolean> {
  const id = toObjectId(String(monitorId), "monitor");
  const key = id.toString();
  const cached = readMaintenanceCache(key, now.getTime());
  if (cached) return cached.inMaintenance;

  const activeWindows = await MaintenanceWindow.find({
    monitors: id,
    startsAt: { $lte: now },
    endsAt: { $gt: now },
  })
    .select("_id")
    .limit(50)
    .maxTimeMS(5000)
    .lean();
  const entry: MaintenanceCacheEntry = {
    expiresAt: now.getTime() + MAINTENANCE_CACHE_TTL_MS,
    inMaintenance: activeWindows.length > 0,
  };
  writeMaintenanceCache(key, entry);
  return entry.inMaintenance;
}

/**
 * Returns whether any active window for a monitor suppresses alerts.
 */
export async function shouldSuppressMaintenanceAlerts(
  monitorId: string | Types.ObjectId,
  now = new Date(),
): Promise<boolean> {
  const id = toObjectId(String(monitorId), "monitor");
  return Boolean(
    await MaintenanceWindow.exists({
      monitors: id,
      suppressAlerts: true,
      startsAt: { $lte: now },
      endsAt: { $gt: now },
    }).maxTimeMS(5000),
  );
}

/**
 * Creates an owner-scoped maintenance window after monitor and quota checks.
 */
export async function createMaintenanceWindow(
  ownerId: string,
  input: CreateMaintenanceWindowInput,
) {
  const owner = ownerObjectId(ownerId);
  const now = new Date();
  assertValidWindowDates(input.startsAt, input.endsAt, now);
  const monitorIds = await assertOwnedMonitors(owner, input.monitors);
  if ((await countLiveWindows(owner, now)) >= MAX_WINDOW_COUNT) {
    throw new HttpError(
      403,
      "You can have at most 20 upcoming or active maintenance windows.",
    );
  }

  const window = await MaintenanceWindow.create({
    owner,
    title: input.title,
    ...(input.description === undefined
      ? {}
      : { description: input.description }),
    monitors: monitorIds,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    suppressAlerts: input.suppressAlerts,
  });
  await invalidateMonitorCaches(monitorIds);
  return populatedWindow(owner, window._id, new Date());
}

/**
 * Lists a user's paginated maintenance windows with computed lifecycle status.
 */
export async function listMaintenanceWindows(
  ownerId: string,
  query: ListMaintenanceWindowsQuery,
) {
  const owner = ownerObjectId(ownerId);
  const now = new Date();
  const startsAt: { $gte?: Date; $lte?: Date; $gt?: Date } = {};
  if (query.from) startsAt.$gte = query.from;
  if (query.to) startsAt.$lte = query.to;
  const endsAt: { $gt?: Date; $lte?: Date } = {};
  if (query.status === "upcoming") startsAt.$gt = now;
  if (query.status === "active") {
    if (!startsAt.$lte || startsAt.$lte > now) startsAt.$lte = now;
    endsAt.$gt = now;
  }
  if (query.status === "completed") endsAt.$lte = now;
  const filter = {
    owner,
    ...(Object.keys(startsAt).length > 0 ? { startsAt } : {}),
    ...(Object.keys(endsAt).length > 0 ? { endsAt } : {}),
    ...(query.monitorId === undefined
      ? {}
      : { monitors: toObjectId(query.monitorId, "monitor") }),
  };
  const skip = (query.page - 1) * query.limit;
  const [windows, total] = await Promise.all([
    MaintenanceWindow.find(filter)
      .select(
        "_id title description monitors startsAt endsAt suppressAlerts endedEarlyAt createdAt updatedAt",
      )
      .populate<{ monitors: PopulatedMonitor[] }>({
        path: "monitors",
        select: "_id name",
      })
      .sort({ startsAt: -1 })
      .skip(skip)
      .limit(query.limit)
      .maxTimeMS(5000)
      .lean(),
    MaintenanceWindow.countDocuments(filter).maxTimeMS(5000),
  ]);
  return {
    items: windows.map((window) => toWindowView(window, now)),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

/**
 * Returns one maintenance window only to its owner.
 */
export async function getMaintenanceWindow(
  ownerId: string,
  windowId: string,
) {
  const owner = ownerObjectId(ownerId);
  const id = toObjectId(windowId, "maintenance window");
  const window = await populatedWindow(owner, id, new Date());
  if (!window) throw new HttpError(404, "Maintenance window not found.");
  return window;
}

/**
 * Applies partial edits allowed by the window's current lifecycle state.
 */
export async function updateMaintenanceWindow(
  ownerId: string,
  windowId: string,
  input: UpdateMaintenanceWindowInput,
) {
  const owner = ownerObjectId(ownerId);
  const id = toObjectId(windowId, "maintenance window");
  const window = await MaintenanceWindow.findOne({ _id: id, owner })
    .maxTimeMS(5000);
  if (!window) throw new HttpError(404, "Maintenance window not found.");
  const now = new Date();
  const status = getWindowStatus(window, now);
  if (!canEditWindow(status, input, now)) {
    throw new HttpError(
      409,
      status === "completed"
        ? "Completed maintenance windows cannot be edited."
        : "Active windows may only change title, description, or endsAt after now.",
    );
  }

  const startsAt = input.startsAt ?? window.startsAt;
  const endsAt = input.endsAt ?? window.endsAt;
  assertValidWindowDates(startsAt, endsAt, now);
  const newMonitorIds =
    input.monitors === undefined
      ? window.monitors
      : await assertOwnedMonitors(owner, input.monitors);
  const previousMonitorIds = [...window.monitors];

  if (input.title !== undefined) window.title = input.title;
  if (input.description !== undefined) window.description = input.description;
  if (input.startsAt !== undefined) window.startsAt = input.startsAt;
  if (input.endsAt !== undefined) window.endsAt = input.endsAt;
  if (input.suppressAlerts !== undefined) {
    window.suppressAlerts = input.suppressAlerts;
  }
  if (input.monitors !== undefined) window.monitors = newMonitorIds;
  await window.save();
  await invalidateMonitorCaches([...previousMonitorIds, ...newMonitorIds]);
  return populatedWindow(owner, id, new Date());
}

async function endActiveWindow(
  owner: Types.ObjectId,
  id: Types.ObjectId,
  now: Date,
): Promise<Types.ObjectId[]> {
  const window = await MaintenanceWindow.findOne({ _id: id, owner })
    .maxTimeMS(5000);
  if (!window) throw new HttpError(404, "Maintenance window not found.");
  if (getWindowStatus(window, now) !== "active") {
    throw new HttpError(409, "Only active maintenance windows can end now.");
  }
  window.endsAt = now;
  window.endedEarlyAt = now;
  await window.save();
  const monitorIds = [...window.monitors];
  await invalidateMonitorCaches(monitorIds);
  await reconcileEndedMonitors(monitorIds, now);
  return monitorIds;
}

/**
 * Ends an active window early and immediately reconciles eligible monitors.
 */
export async function endMaintenanceWindowNow(
  ownerId: string,
  windowId: string,
) {
  const owner = ownerObjectId(ownerId);
  const id = toObjectId(windowId, "maintenance window");
  await endActiveWindow(owner, id, new Date());
  return getMaintenanceWindow(ownerId, windowId);
}

/**
 * Deletes an owner-scoped window, requiring force to end an active one first.
 */
export async function deleteMaintenanceWindow(
  ownerId: string,
  windowId: string,
  force: boolean,
): Promise<void> {
  const owner = ownerObjectId(ownerId);
  const id = toObjectId(windowId, "maintenance window");
  const now = new Date();
  const window = await MaintenanceWindow.findOne({ _id: id, owner })
    .maxTimeMS(5000);
  if (!window) throw new HttpError(404, "Maintenance window not found.");
  const status = getWindowStatus(window, now);
  if (status === "active") {
    if (!force) {
      throw new HttpError(
        409,
        "Deleting an active window requires ?force=true.",
      );
    }
    await endActiveWindow(owner, id, now);
  }
  const monitorIds = [...window.monitors];
  await MaintenanceWindow.deleteOne({ _id: id, owner }).maxTimeMS(5000);
  await invalidateMonitorCaches(monitorIds);
}

/**
 * Activates current windows and reconciles every end boundary since the
 * previous successful tick, plus monitors left stale in maintenance status.
 */
export async function runMaintenanceTick(
  now: Date,
  previousRunAt: Date | null,
): Promise<MaintenanceTickResult> {
  const result: MaintenanceTickResult = {
    success: false,
    activeWindows: 0,
    activatedMonitors: 0,
    endedWindows: 0,
    resetMonitors: 0,
    queuedChecks: 0,
  };

  try {
    const activeWindows = await MaintenanceWindow.find({
      startsAt: { $lte: now },
      endsAt: { $gt: now },
    })
      .select("monitors -_id")
      .maxTimeMS(5000)
      .lean();
    result.activeWindows = activeWindows.length;
    const activeMonitorIds = new Map<string, Types.ObjectId>();
    for (const window of activeWindows) {
      addUniqueIds(activeMonitorIds, window.monitors);
    }
    if (activeMonitorIds.size > 0) {
      const activeIds = [...activeMonitorIds.values()];
      const monitorsToActivate = await Monitor.find({
        _id: { $in: activeIds },
        isPaused: false,
        status: { $ne: "maintenance" },
      })
        .select("_id")
        .maxTimeMS(5000)
        .lean();
      if (monitorsToActivate.length > 0) {
        const activation = await Monitor.bulkWrite(
          monitorsToActivate.map((monitor) => ({
            updateOne: {
              filter: {
                _id: monitor._id,
                isPaused: false,
                status: { $ne: "maintenance" },
              },
              update: { $set: { status: "maintenance" } },
            },
          })),
          { ordered: false },
        );
        result.activatedMonitors = activation.modifiedCount;
      }
      invalidateMaintenanceAnswers(activeIds);
    }

    const endedFilter = {
      $or: [
        {
          endsAt: {
            $gt: previousRunAt,
            $lte: now,
          },
        },
        {
          endedEarlyAt: {
            $gt: previousRunAt,
            $lte: now,
          },
        },
      ],
    };
    const endedWindows = previousRunAt
      ? await MaintenanceWindow.find(endedFilter)
          .select("monitors -_id")
          .maxTimeMS(5000)
          .lean()
      : [];
    result.endedWindows = endedWindows.length;
    const endedMonitorIds = new Map<string, Types.ObjectId>();
    for (const window of endedWindows) {
      addUniqueIds(endedMonitorIds, window.monitors);
    }

    const staleMaintenanceMonitors = await Monitor.find({
      status: "maintenance",
      isPaused: false,
    })
      .select("_id")
      .maxTimeMS(5000)
      .lean();
    addUniqueIds(
      endedMonitorIds,
      staleMaintenanceMonitors.map((monitor) => monitor._id),
    );

    const reconciled = await reconcileEndedMonitors(
      [...endedMonitorIds.values()],
      now,
    );
    result.resetMonitors = reconciled.resetMonitors;
    result.queuedChecks = reconciled.queuedChecks;
    result.success = true;
  } catch (error: unknown) {
    console.error(
      JSON.stringify({
        event: "maintenance_tick_failed",
        activeWindows: result.activeWindows,
        activatedMonitors: result.activatedMonitors,
        endedWindows: result.endedWindows,
        resetMonitors: result.resetMonitors,
        queuedChecks: result.queuedChecks,
        errorName: error instanceof Error ? error.name : "UnknownError",
        errorMessage: error instanceof Error ? error.message : "Unknown error",
      }),
    );
  }
  return result;
}

/** Reads the tick cursor retained in Redis across worker restarts. */
export async function getMaintenanceTickCursor(): Promise<Date | null> {
  const value = await maintenanceQueueRedisConnection.get("maintenance:tick:last-run");
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

/** Advances the tick cursor only after a successful reconciliation. */
export async function saveMaintenanceTickCursor(now: Date): Promise<void> {
  await maintenanceQueueRedisConnection.set(
    "maintenance:tick:last-run",
    now.toISOString(),
  );
}

