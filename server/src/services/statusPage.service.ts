import { createHash } from "node:crypto";
import { Types, type PipelineStage } from "mongoose";
import { CheckResult } from "../models/checkResult.model.js";
import { Incident } from "../models/incident.model.js";
import { MaintenanceWindow } from "../models/maintenanceWindow.model.js";
import { Monitor } from "../models/monitor.model.js";
import { Rollup } from "../models/rollup.model.js";
import { StatusPage } from "../models/statusPage.model.js";
import { HttpError } from "../utils/httpError.js";
import {
  DAY_MS,
  dayBucketStart,
  hourBucketStart,
} from "../utils/buckets.js";
import {
  buildPublicStatusPayload,
  type PublicComponentInput,
  type PublicIncidentInput,
  type PublicResolvedIncidentInput,
  type PublicScheduledMaintenanceInput,
  type PublicStatusPayload,
} from "../utils/statusPage.js";
import { getWindowStatus } from "../utils/intervals.js";
import { assertValidStatusSlug } from "../utils/slug.js";
import type {
  StatusPageComponentInput,
  StatusPageCreateInput,
  StatusPageUpdateInput,
} from "../validators/statusPage.schema.js";

interface MonitorStatusRecord {
  _id: Types.ObjectId;
  status: string;
  isPaused: boolean;
}

interface DailyRollupRecord {
  monitor: Types.ObjectId;
  bucketStart: Date;
  totalChecks: number;
  successChecks: number;
}

interface TodayRollupRecord {
  _id: Types.ObjectId;
  totalChecks: number;
  successChecks: number;
}

interface PublicIncidentRecord {
  monitor: Types.ObjectId;
  status: "open" | "acknowledged" | "resolved";
  startedAt: Date;
  resolvedAt?: Date;
  durationSec?: number;
}

interface PublicMaintenanceWindowRecord {
  title: string;
  monitors: Types.ObjectId[];
  startsAt: Date;
  endsAt: Date;
}

interface PublicCacheEntry {
  expiresAt: number;
  payload: PublicStatusPayload;
  etag: string;
}

export type PublicStatusLookup =
  | { kind: "not_found" }
  | { kind: "private" }
  | { kind: "public"; payload: PublicStatusPayload; etag: string };

const publicCache = new Map<string, PublicCacheEntry>();
const PUBLIC_CACHE_TTL_MS = 30_000;
const PUBLIC_CACHE_MAX_ENTRIES = 200;

function objectId(id: string, label: string): Types.ObjectId {
  if (!/^[\da-f]{24}$/i.test(id) || !Types.ObjectId.isValid(id)) {
    throw new HttpError(400, `Invalid ${label} id.`);
  }
  return new Types.ObjectId(id);
}

function ownerObjectId(ownerId: string): Types.ObjectId {
  if (!Types.ObjectId.isValid(ownerId)) {
    throw new HttpError(401, "Authentication required.");
  }
  return new Types.ObjectId(ownerId);
}

function componentDocuments(components: readonly StatusPageComponentInput[]) {
  const seen = new Set(components.map((component) => component.monitor));
  if (seen.size !== components.length) {
    throw new HttpError(400, "A monitor can appear only once on a status page.");
  }
  return components.map((component) => ({
    monitor: new Types.ObjectId(component.monitor),
    displayName: component.displayName,
    order: component.order,
    ...(component.group === undefined ? {} : { group: component.group }),
  }));
}

async function assertOwnedMonitors(
  owner: Types.ObjectId,
  components: readonly StatusPageComponentInput[],
): Promise<void> {
  if (components.length === 0) return;
  const ids = components.map((component) => objectId(component.monitor, "monitor"));
  const owned = await Monitor.find({ owner, _id: { $in: ids } })
    .select("_id")
    .maxTimeMS(5000)
    .lean();
  if (owned.length !== ids.length) {
    throw new HttpError(404, "One or more monitors were not found.");
  }
}

function componentInfo(
  components: readonly {
    componentId: string;
    monitor: string;
    displayName: string;
    order: number;
    group?: string | null;
  }[],
  monitors: readonly { _id: Types.ObjectId; name: string }[],
) {
  const namesById = new Map(
    monitors.map((monitor) => [monitor._id.toString(), monitor.name]),
  );
  return components.map((component) => ({
    id: component.componentId,
    monitorId: component.monitor,
    monitorName: namesById.get(component.monitor) ?? "Monitor unavailable",
    displayName: component.displayName,
    order: component.order,
    ...(typeof component.group !== "string" ? {} : { group: component.group }),
  }));
}

function readCache(slug: string, now: number): PublicCacheEntry | null {
  const entry = publicCache.get(slug);
  if (!entry) return null;
  if (entry.expiresAt <= now) {
    publicCache.delete(slug);
    return null;
  }
  publicCache.delete(slug);
  publicCache.set(slug, entry);
  return entry;
}

function writeCache(
  slug: string,
  payload: PublicStatusPayload,
  now: Date,
): PublicCacheEntry {
  const entry = {
    payload,
    etag: `"${createHash("sha256").update(JSON.stringify(payload)).digest("hex")}"`,
    expiresAt: now.getTime() + PUBLIC_CACHE_TTL_MS,
  };
  publicCache.delete(slug);
  publicCache.set(slug, entry);
  if (publicCache.size > PUBLIC_CACHE_MAX_ENTRIES) {
    const oldest = publicCache.keys().next().value;
    if (oldest !== undefined) publicCache.delete(oldest);
  }
  return entry;
}

/** Removes a public payload from the process cache after page edits/deletion. */
export function invalidatePublicStatusCache(slug: string): void {
  publicCache.delete(slug);
}

/**
 * Invalidates cached public pages containing any of the supplied monitors.
 */
export async function invalidatePublicStatusCacheForMonitors(
  monitorIds: readonly Types.ObjectId[],
): Promise<void> {
  if (monitorIds.length === 0) return;
  const pages = await StatusPage.find({
    "components.monitor": { $in: monitorIds },
  })
    .select("slug -_id")
    .maxTimeMS(5000)
    .lean();
  for (const page of pages) invalidatePublicStatusCache(page.slug);
}

/**
 * Creates a page after enforcing the per-owner page limit and monitor ownership.
 */
export async function createStatusPage(
  ownerId: string,
  input: StatusPageCreateInput,
) {
  const owner = ownerObjectId(ownerId);
  await assertOwnedMonitors(owner, input.components);
  if (!(await isStatusSlugAvailable(input.slug))) {
    throw new HttpError(409, "That status page slug is already in use.");
  }
  const pageCount = await StatusPage.countDocuments({ owner }).maxTimeMS(5000);
  if (pageCount >= 3) {
    throw new HttpError(403, "You can create at most 3 status pages.");
  }
  const page = await StatusPage.create({
    owner,
    slug: input.slug,
    title: input.title,
    ...(input.description === undefined ? {} : { description: input.description }),
    brandColor: input.brandColor,
    isPublic: input.isPublic,
    showUptimeDays: input.showUptimeDays,
    components: componentDocuments(input.components),
  });
  return getStatusPageDetail(ownerId, page.id);
}

/** Lists only the authenticated owner's status pages. */
export async function listStatusPages(ownerId: string) {
  const owner = ownerObjectId(ownerId);
  const pages = await StatusPage.find({ owner })
    .select("slug title brandColor isPublic showUptimeDays components createdAt updatedAt")
    .sort({ createdAt: -1 })
    .maxTimeMS(5000)
    .lean();
  return pages.map((page) => ({
    id: page._id.toString(),
    slug: page.slug,
    title: page.title,
    brandColor: page.brandColor,
    isPublic: page.isPublic,
    showUptimeDays: page.showUptimeDays,
    componentsCount: page.components.length,
    createdAt: page.createdAt,
    updatedAt: page.updatedAt,
  }));
}

/** Returns page details and component monitor names, scoped to the page owner. */
export async function getStatusPageDetail(ownerId: string, pageId: string) {
  const owner = ownerObjectId(ownerId);
  const id = objectId(pageId, "status page");
  const page = await StatusPage.findOne({ _id: id, owner })
    .maxTimeMS(5000)
    .lean();
  if (!page) throw new HttpError(404, "Status page not found.");

  const monitorIds = page.components.map((component) => component.monitor);
  const monitors =
    monitorIds.length === 0
      ? []
      : await Monitor.find({ owner, _id: { $in: monitorIds } })
          .select("_id name")
          .maxTimeMS(5000)
          .lean();
  return {
    id: page._id.toString(),
    slug: page.slug,
    title: page.title,
    ...(typeof page.description !== "string"
      ? {}
      : { description: page.description }),
    brandColor: page.brandColor,
    isPublic: page.isPublic,
    showUptimeDays: page.showUptimeDays,
    components: componentInfo(
      page.components
        .map((component) => ({
          componentId: component._id.toString(),
          monitor: component.monitor.toString(),
          displayName: component.displayName,
          order: component.order,
          ...(typeof component.group !== "string"
            ? {}
            : { group: component.group }),
        }))
        .sort((left, right) => left.order - right.order),
      monitors,
    ),
    createdAt: page.createdAt,
    updatedAt: page.updatedAt,
  };
}

/** Updates one owner-scoped page and invalidates affected public slugs. */
export async function updateStatusPage(
  ownerId: string,
  pageId: string,
  input: StatusPageUpdateInput,
) {
  const owner = ownerObjectId(ownerId);
  const id = objectId(pageId, "status page");
  const page = await StatusPage.findOne({ _id: id, owner }).maxTimeMS(5000);
  if (!page) throw new HttpError(404, "Status page not found.");
  const oldSlug = page.slug;
  if (input.components !== undefined) {
    await assertOwnedMonitors(owner, input.components);
    page.set({ components: componentDocuments(input.components) });
  }
  if (input.slug !== undefined) page.slug = input.slug;
  if (input.title !== undefined) page.title = input.title;
  if (input.description !== undefined) page.description = input.description;
  if (input.brandColor !== undefined) page.brandColor = input.brandColor;
  if (input.isPublic !== undefined) page.isPublic = input.isPublic;
  if (input.showUptimeDays !== undefined) {
    page.showUptimeDays = input.showUptimeDays;
  }
  await page.save();
  invalidatePublicStatusCache(oldSlug);
  invalidatePublicStatusCache(page.slug);
  return getStatusPageDetail(ownerId, page.id);
}

/** Deletes an owner-scoped page and invalidates its public cache entry. */
export async function deleteStatusPage(
  ownerId: string,
  pageId: string,
): Promise<void> {
  const owner = ownerObjectId(ownerId);
  const id = objectId(pageId, "status page");
  const page = await StatusPage.findOneAndDelete({ _id: id, owner })
    .select("slug")
    .maxTimeMS(5000)
    .lean();
  if (!page) throw new HttpError(404, "Status page not found.");
  invalidatePublicStatusCache(page.slug);
}

/** Checks global slug availability after validating its public URL format. */
export async function isStatusSlugAvailable(slug: string): Promise<boolean> {
  assertValidStatusSlug(slug);
  return !(await StatusPage.exists({ slug }).maxTimeMS(5000));
}

function utcDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function roundToOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

function getShowUptimeDays(value: number): 30 | 60 | 90 {
  if (value === 30 || value === 60 || value === 90) return value;
  throw new Error("Stored status page has an invalid uptime window.");
}

async function buildCachedPublicStatus(
  page: NonNullable<Awaited<ReturnType<typeof StatusPage.findOne>>>,
  now: Date,
): Promise<PublicStatusPayload> {
  const components = page.components;
  const monitorIds = components.map((component) => component.monitor);
  const showDays = getShowUptimeDays(page.showUptimeDays);
  const todayStart = dayBucketStart(now);
  const currentHourStart = hourBucketStart(now);
  const firstDay = new Date(todayStart.getTime() - (showDays - 1) * DAY_MS);
  const incidentFrom = new Date(now.getTime() - 14 * DAY_MS);
  const maintenanceUntil = new Date(now.getTime() + 14 * DAY_MS);

  const monitorQuery =
    monitorIds.length === 0
      ? Promise.resolve([] as MonitorStatusRecord[])
      : Monitor.find({ owner: page.owner, _id: { $in: monitorIds } })
          .select("_id status isPaused")
          .maxTimeMS(5000)
          .lean<MonitorStatusRecord[]>();
  const dailyQuery =
    monitorIds.length === 0
      ? Promise.resolve([] as DailyRollupRecord[])
      : Rollup.find({
          owner: page.owner,
          monitor: { $in: monitorIds },
          granularity: "day",
          bucketStart: { $gte: firstDay, $lt: todayStart },
        })
          .select("monitor bucketStart totalChecks successChecks -_id")
          .maxTimeMS(5000)
          .lean<DailyRollupRecord[]>();

  const todayPipeline: PipelineStage[] = [
    {
      $match: {
        owner: page.owner,
        monitor: { $in: monitorIds },
        granularity: "hour",
        bucketStart: { $gte: todayStart, $lt: currentHourStart },
      },
    },
    {
      $project: {
        _id: 0,
        monitor: 1,
        totalChecks: 1,
        successChecks: 1,
      },
    },
    {
      $unionWith: {
        coll: CheckResult.collection.name,
        pipeline: [
          {
            $match: {
              monitor: { $in: monitorIds },
              checkedAt: { $gte: currentHourStart, $lt: now },
            },
          },
          {
            $group: {
              _id: "$monitor",
              totalChecks: { $sum: 1 },
              successChecks: {
                $sum: { $cond: ["$success", 1, 0] },
              },
            },
          },
          {
            $project: {
              _id: 0,
              monitor: "$_id",
              totalChecks: 1,
              successChecks: 1,
            },
          },
        ],
      },
    },
    {
      $group: {
        _id: "$monitor",
        totalChecks: { $sum: "$totalChecks" },
        successChecks: { $sum: "$successChecks" },
      },
    },
  ];
  const todayQuery =
    monitorIds.length === 0
      ? Promise.resolve([] as TodayRollupRecord[])
      : Rollup.aggregate<TodayRollupRecord>(todayPipeline)
          .allowDiskUse(false)
          .option({ maxTimeMS: 5000 })
          .exec();
  const incidentQuery =
    monitorIds.length === 0
      ? Promise.resolve([] as PublicIncidentRecord[])
      : Incident.find({
          owner: page.owner,
          monitor: { $in: monitorIds },
          $or: [
            { status: { $in: ["open", "acknowledged"] } },
            {
              status: "resolved",
              startedAt: { $gte: incidentFrom, $lte: now },
            },
          ],
        })
          .select("monitor status startedAt resolvedAt durationSec -_id")
          .sort({ startedAt: -1 })
          .maxTimeMS(5000)
          .lean<PublicIncidentRecord[]>();
  const maintenanceQuery =
    monitorIds.length === 0
      ? Promise.resolve([] as PublicMaintenanceWindowRecord[])
      : MaintenanceWindow.find({
          owner: page.owner,
          monitors: { $in: monitorIds },
          startsAt: { $lte: maintenanceUntil },
          endsAt: { $gt: now },
        })
          .select("title monitors startsAt endsAt -_id")
          .maxTimeMS(5000)
          .lean<PublicMaintenanceWindowRecord[]>();

  const [
    monitors,
    dailyRollups,
    todayRollups,
    incidents,
    maintenanceWindows,
  ] = await Promise.all([
    monitorQuery,
    dailyQuery,
    todayQuery,
    incidentQuery,
    maintenanceQuery,
  ]);
  const monitorById = new Map(
    monitors.map((monitor) => [monitor._id.toString(), monitor]),
  );
  const allowedMonitorIds = new Set(monitorById.keys());
  const dailyByMonitor = new Map<string, Map<string, DailyRollupRecord>>();
  for (const rollup of dailyRollups) {
    const monitorId = rollup.monitor.toString();
    if (!allowedMonitorIds.has(monitorId)) continue;
    const byDate = dailyByMonitor.get(monitorId) ?? new Map();
    byDate.set(utcDate(rollup.bucketStart), rollup);
    dailyByMonitor.set(monitorId, byDate);
  }
  const todayByMonitor = new Map(
    todayRollups
      .filter((rollup) => allowedMonitorIds.has(rollup._id.toString()))
      .map((rollup) => [rollup._id.toString(), rollup]),
  );

  const sortedPageComponents = [...components].sort(
    (left, right) => left.order - right.order,
  );
  const activeMaintenanceMonitorIds = new Set(
    maintenanceWindows
      .filter((window) => getWindowStatus(window, now) === "active")
      .flatMap((window) => window.monitors.map(String)),
  );
  const publicComponents: PublicComponentInput[] = sortedPageComponents
    .map((component) => {
      const monitorId = component.monitor.toString();
      const monitor = monitorById.get(monitorId);
      const daily = dailyByMonitor.get(monitorId);
      const dayValues = daily ? [...daily.values()] : [];
      const today = todayByMonitor.get(monitorId);
      const totalChecks =
        dayValues.reduce((sum, day) => sum + day.totalChecks, 0) +
        (today?.totalChecks ?? 0);
      const successChecks =
        dayValues.reduce((sum, day) => sum + day.successChecks, 0) +
        (today?.successChecks ?? 0);
      const days = dayValues.map((day) => ({
        date: utcDate(day.bucketStart),
        uptimePct:
          day.totalChecks === 0
            ? null
            : roundToOneDecimal(
                (day.successChecks / day.totalChecks) * 100,
              ),
      }));
      if (today && today.totalChecks > 0) {
        days.push({
          date: utcDate(todayStart),
          uptimePct: roundToOneDecimal(
            (today.successChecks / today.totalChecks) * 100,
          ),
        });
      }
      const result: PublicComponentInput = {
        componentId: component._id.toString(),
        displayName: component.displayName,
        monitorStatus:
          monitor &&
          activeMaintenanceMonitorIds.has(monitorId) &&
          !monitor.isPaused
            ? "maintenance"
            : monitor?.status ?? "unknown",
        isPaused: monitor?.isPaused ?? false,
        totalChecks,
        successChecks,
        days,
      };
      if (typeof component.group === "string") result.group = component.group;
      return result;
    });

  const componentByMonitor = new Map(
    components.map((component) => [
      component.monitor.toString(),
      {
        componentId: component._id.toString(),
        componentName: component.displayName,
      },
    ]),
  );
  const activeIncidents: PublicIncidentInput[] = [];
  const recentIncidents: PublicResolvedIncidentInput[] = [];
  for (const incident of incidents) {
    const monitorId = incident.monitor.toString();
    const component = componentByMonitor.get(monitorId);
    if (!component || !allowedMonitorIds.has(monitorId)) continue;
    if (incident.status === "open" || incident.status === "acknowledged") {
      activeIncidents.push({
        componentId: component.componentId,
        componentName: component.componentName,
        status: incident.status,
        startedAt: incident.startedAt,
      });
    } else if (incident.resolvedAt) {
      recentIncidents.push({
        componentName: component.componentName,
        startedAt: incident.startedAt,
        resolvedAt: incident.resolvedAt,
        durationSec:
          incident.durationSec ??
          Math.max(
            0,
            Math.floor(
              (incident.resolvedAt.getTime() - incident.startedAt.getTime()) /
                1000,
            ),
          ),
      });
    }
  }

  const scheduledMaintenance: PublicScheduledMaintenanceInput[] =
    maintenanceWindows.flatMap((window) => {
      const componentNames = window.monitors.flatMap((monitorId) => {
        const id = monitorId.toString();
        if (!allowedMonitorIds.has(id)) return [];
        const component = componentByMonitor.get(id);
        return component ? [component.componentName] : [];
      });
      if (componentNames.length === 0) return [];
      const status = getWindowStatus(window, now);
      if (status === "completed") return [];
      return [{
        title: window.title,
        componentNames,
        startsAt: window.startsAt,
        endsAt: window.endsAt,
        status,
      }];
    });

  return buildPublicStatusPayload({
    page: {
      title: page.title,
      ...(typeof page.description !== "string"
        ? {}
        : { description: page.description }),
      brandColor: page.brandColor,
      showUptimeDays: showDays,
    },
    components: publicComponents,
    activeIncidents,
    recentIncidents,
    scheduledMaintenance,
    generatedAt: now,
  });
}

/**
 * Builds an allow-listed public payload with a 30-second bounded LRU cache.
 */
export async function getPublicStatusPage(
  slug: string,
  now = new Date(),
): Promise<PublicStatusLookup> {
  assertValidStatusSlug(slug);
  const cached = readCache(slug, now.getTime());
  if (cached) {
    return { kind: "public", payload: cached.payload, etag: cached.etag };
  }

  const page = await StatusPage.findOne({ slug }).maxTimeMS(5000);
  if (!page) return { kind: "not_found" };
  if (!page.isPublic) return { kind: "private" };
  const payload = await buildCachedPublicStatus(page, now);
  const cacheEntry = writeCache(slug, payload, now);
  return {
    kind: "public",
    payload: cacheEntry.payload,
    etag: cacheEntry.etag,
  };
}
