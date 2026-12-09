import { Types, type PipelineStage } from "mongoose";
import { CheckResult } from "../models/checkResult.model.js";
import { Incident } from "../models/incident.model.js";
import { Monitor } from "../models/monitor.model.js";
import { Rollup } from "../models/rollup.model.js";
import { percentile } from "../utils/percentile.js";
import { HttpError } from "../utils/httpError.js";
import { detectMongoPercentileSupport } from "../utils/mongoCapabilities.js";
import { dayBucketStart, hourBucketStart } from "../utils/buckets.js";
import type { StatsRange } from "../utils/timeRange.js";
import {
  calculateUptimePct,
  fillMissingBuckets,
  getBucketStart,
  reshapeSparklines,
  resolveRange,
  roundToOneDecimal,
  type RawSeriesBucket,
  type SparklineGroup,
  type SparklineSample,
} from "../utils/timeRange.js";
import { checkResultService } from "../services";

interface RawPercentileFields {
  p95Values?: (number | null)[];
}

interface RawOverallStats extends RawPercentileFields {
  totalChecks?: number;
  failedChecks?: number;
  successfulChecks?: number;
  avgMs?: number | null;
}

interface RawSeriesStats extends RawPercentileFields {
  t: Date;
  total: number;
  failed: number;
  avgMs: number | null;
}

interface RawStatsFacet {
  overall: RawOverallStats[];
  series: RawSeriesStats[];
}

interface StatsSeriesItem {
  t: string;
  total: number;
  failed: number;
  successRate: number | null;
  avgMs: number | null;
  p95Ms: number | null;
}

export interface MonitorStatsResponse {
  range: StatsRange;
  from: string;
  to: string;
  uptimePct: number | null;
  avgMs: number | null;
  p95Ms: number | null;
  totalChecks: number;
  failedChecks: number;
  incidentsInRange: number;
  series: StatsSeriesItem[];
}

interface CachedStats {
  expiresAt: number;
  value: MonitorStatsResponse;
}

interface RawSummaryRow {
  total: number;
  up: number;
  down: number;
  degraded: number;
  paused: number;
  pending: number;
  avgUptimePct30d: number | null;
}

interface RawSparklineRow {
  _id: Types.ObjectId;
  samples: SparklineSample[];
}

interface RawCurrentHourStats extends RawPercentileFields {
  totalChecks: number;
  successChecks: number;
  avgMs: number | null;
}

interface RollupStatsRecord {
  bucketStart: Date;
  totalChecks: number;
  successChecks: number;
  avgMs?: number | null;
  p95Ms?: number | null;
}

interface StatsAccumulator {
  totalChecks: number;
  successChecks: number;
  weightedResponseMs: number;
  latencyChecks: number;
  p95Ms: number | null;
}

const statsCache = new Map<string, CachedStats>();
const statsCacheTtlMs = 15_000;
const statsCacheMaxEntries = 500;

export { detectMongoPercentileSupport } from "../utils/mongoCapabilities.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isMaxTimeError(error: unknown): boolean {
  if (!isRecord(error)) return false;
  return (
    error.code === 50 ||
    error.codeName === "MaxTimeMSExpired" ||
    (error instanceof Error && /time limit/i.test(error.message))
  );
}

async function withFriendlyTimeout<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error: unknown) {
    if (isMaxTimeError(error)) {
      throw new HttpError(
        503,
        "The statistics query took too long. Please try again.",
      );
    }
    throw error;
  }
}

function getCachedStats(key: string, now: number): MonitorStatsResponse | null {
  const cached = statsCache.get(key);
  if (!cached) return null;
  if (cached.expiresAt <= now) {
    statsCache.delete(key);
    return null;
  }
  statsCache.delete(key);
  statsCache.set(key, cached);
  return cached.value;
}

function cacheStats(
  key: string,
  value: MonitorStatsResponse,
  now: number,
): void {
  statsCache.delete(key);
  statsCache.set(key, { value, expiresAt: now + statsCacheTtlMs });
  if (statsCache.size > statsCacheMaxEntries) {
    const oldestKey = statsCache.keys().next().value;
    if (oldestKey !== undefined) statsCache.delete(oldestKey);
  }
}

function percentileValue(values: (number | null)[] | undefined): number | null {
  const value = values?.[0];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function percentileExpression() {
  return {
    $cond: [
      {
        $and: [{ $eq: ["$success", true] }, { $isNumber: "$responseMs" }],
      },
      "$responseMs",
      null,
    ],
  };
}

function aggregatePercentileField(
  isSupported: boolean,
): Record<string, unknown> {
  return isSupported
    ? {
        p95Values: {
          $percentile: {
            input: percentileExpression(),
            p: [0.95],
            method: "approximate",
          },
        },
      }
    : {};
}

function buildStatsPipeline(
  monitorId: Types.ObjectId,
  from: Date,
  to: Date,
  bucketUnit: "hour" | "day",
  bucketSize: number,
  percentileSupported: boolean,
): PipelineStage[] {
  const responseTimeInput = percentileExpression();
  const percentileField = aggregatePercentileField(percentileSupported);
  const match: PipelineStage.Match = {
    $match: { monitor: monitorId, checkedAt: { $gte: from, $lte: to } },
  };
  const pipeline = [
    match,
    {
      $facet: {
        overall: [
          {
            $group: {
              _id: null,
              totalChecks: { $sum: 1 },
              failedChecks: {
                $sum: { $cond: [{ $eq: ["$success", false] }, 1, 0] },
              },
              successfulChecks: {
                $sum: { $cond: ["$success", 1, 0] },
              },
              avgMs: { $avg: responseTimeInput },
              ...percentileField,
            },
          },
        ],
        series: [
          {
            $group: {
              _id: {
                $dateTrunc: {
                  date: "$checkedAt",
                  unit: bucketUnit,
                  binSize: bucketSize,
                  timezone: "UTC",
                },
              },
              total: { $sum: 1 },
              failed: {
                $sum: { $cond: [{ $eq: ["$success", false] }, 1, 0] },
              },
              avgMs: { $avg: responseTimeInput },
              ...percentileField,
            },
          },
          {
            $project: {
              _id: 0,
              t: "$_id",
              total: 1,
              failed: 1,
              avgMs: 1,
              p95Values: 1,
            },
          },
          { $sort: { t: 1 } },
        ],
      },
    },
  ];
  return pipeline as PipelineStage[];
}

async function getFallbackPercentiles(
  monitorId: Types.ObjectId,
  range: ReturnType<typeof resolveRange>,
): Promise<{ overall: number | null; byBucket: Map<string, number> }> {
  const samples = await withFriendlyTimeout(() =>
    CheckResult.find({
      monitor: monitorId,
      checkedAt: { $gte: range.from, $lte: range.to },
      success: true,
    })
      .select("checkedAt responseMs -_id")
      .sort({ checkedAt: -1 })
      .limit(50_000)
      .maxTimeMS(5000)
      .lean(),
  );

  const responseTimes = samples
    .map((sample) => sample.responseMs)
    .filter((value): value is number => typeof value === "number");
  if (responseTimes.length === 0) {
    return { overall: null, byBucket: new Map() };
  }

  const valuesByBucket = new Map<string, number[]>();
  for (const sample of samples) {
    if (typeof sample.responseMs !== "number") continue;
    const bucket = getBucketStart(
      sample.checkedAt,
      range.bucketUnit,
      range.bucketSize,
    ).toISOString();
    const values = valuesByBucket.get(bucket) ?? [];
    values.push(sample.responseMs);
    valuesByBucket.set(bucket, values);
  }

  return {
    overall: percentile(responseTimes, 95),
    byBucket: new Map(
      Array.from(valuesByBucket, ([bucket, values]) => [
        bucket,
        percentile(values, 95),
      ]),
    ),
  };
}

function addStatsToBucket(
  buckets: Map<string, StatsAccumulator>,
  timestamp: Date,
  bucketUnit: "hour" | "day",
  bucketSize: number,
  totalChecks: number,
  successChecks: number,
  avgMs: number | null | undefined,
  p95Ms: number | null | undefined,
): void {
  const bucketStart = getBucketStart(timestamp, bucketUnit, bucketSize);
  const key = bucketStart.toISOString();
  const accumulator = buckets.get(key) ?? {
    totalChecks: 0,
    successChecks: 0,
    weightedResponseMs: 0,
    latencyChecks: 0,
    p95Ms: null,
  };
  accumulator.totalChecks += totalChecks;
  accumulator.successChecks += successChecks;
  if (typeof avgMs === "number") {
    accumulator.weightedResponseMs += avgMs * successChecks;
    accumulator.latencyChecks += successChecks;
  }
  if (typeof p95Ms === "number") {
    accumulator.p95Ms =
      accumulator.p95Ms === null ? p95Ms : Math.max(accumulator.p95Ms, p95Ms);
  }
  buckets.set(key, accumulator);
}

async function getRollupBackedStats(
  monitorId: Types.ObjectId,
  rangeName: Exclude<StatsRange, "24h">,
  range: ReturnType<typeof resolveRange>,
  percentileSupported: boolean,
): Promise<{
  totalChecks: number;
  failedChecks: number;
  avgMs: number | null;
  p95Ms: number | null;
  series: RawSeriesBucket[];
}> {
  const hourlyRange = rangeName === "7d";
  const rollupGranularity = hourlyRange ? "hour" : "day";
  const todayStart = dayBucketStart(range.to);
  const currentHourStart = hourBucketStart(range.to);
  const rollupEnd = hourlyRange ? currentHourStart : todayStart;
  const rollupStart = getBucketStart(
    range.from,
    hourlyRange ? "hour" : "day",
    1,
  );
  const completedRollups = await withFriendlyTimeout(() =>
    Rollup.find({
      monitor: monitorId,
      granularity: rollupGranularity,
      bucketStart: { $gte: rollupStart, $lt: rollupEnd },
    })
      .select("bucketStart totalChecks successChecks avgMs p95Ms -_id")
      .maxTimeMS(5000)
      .lean<RollupStatsRecord[]>(),
  );
  const todayHours = hourlyRange
    ? []
    : await withFriendlyTimeout(() =>
        Rollup.find({
          monitor: monitorId,
          granularity: "hour",
          bucketStart: { $gte: todayStart, $lt: currentHourStart },
        })
          .select("bucketStart totalChecks successChecks avgMs p95Ms -_id")
          .maxTimeMS(5000)
          .lean<RollupStatsRecord[]>(),
      );

  const currentHourStats = await withFriendlyTimeout(() =>
    CheckResult.aggregate<RawCurrentHourStats>([
      {
        $match: {
          monitor: monitorId,
          checkedAt: { $gte: currentHourStart, $lt: range.to },
        },
      },
      {
        $group: {
          _id: null,
          totalChecks: { $sum: 1 },
          successChecks: { $sum: { $cond: ["$success", 1, 0] } },
          avgMs: { $avg: percentileExpression() },
          ...aggregatePercentileField(percentileSupported),
        },
      },
    ])
      .allowDiskUse(false)
      .option({ maxTimeMS: 5000 })
      .exec(),
  );
  const rawCurrent = currentHourStats[0];
  const rawFallbackPercentile =
    rawCurrent && !percentileSupported
      ? (
          await getFallbackPercentiles(monitorId, {
            from: currentHourStart,
            to: range.to,
            bucketUnit: "hour",
            bucketSize: 1,
          })
        ).overall
      : null;
  const rawCurrentP95 =
    rawFallbackPercentile ?? percentileValue(rawCurrent?.p95Values);

  const buckets = new Map<string, StatsAccumulator>();
  const sourceRecords = [...completedRollups, ...todayHours];
  for (const record of sourceRecords) {
    addStatsToBucket(
      buckets,
      record.bucketStart,
      range.bucketUnit,
      range.bucketSize,
      record.totalChecks,
      record.successChecks,
      record.avgMs,
      record.p95Ms,
    );
  }
  if (rawCurrent) {
    addStatsToBucket(
      buckets,
      currentHourStart,
      range.bucketUnit,
      range.bucketSize,
      rawCurrent.totalChecks,
      rawCurrent.successChecks,
      rawCurrent.avgMs,
      rawCurrentP95,
    );
  }

  let totalChecks = 0;
  let successChecks = 0;
  let weightedResponseMs = 0;
  let latencyChecks = 0;
  let p95Ms: number | null = null;
  const series: RawSeriesBucket[] = [];
  for (const [timestamp, bucket] of buckets) {
    totalChecks += bucket.totalChecks;
    successChecks += bucket.successChecks;
    weightedResponseMs += bucket.weightedResponseMs;
    latencyChecks += bucket.latencyChecks;
    if (bucket.p95Ms !== null) {
      p95Ms = p95Ms === null ? bucket.p95Ms : Math.max(p95Ms, bucket.p95Ms);
    }
    series.push({
      t: new Date(timestamp),
      total: bucket.totalChecks,
      failed: bucket.totalChecks - bucket.successChecks,
      avgMs:
        bucket.latencyChecks === 0
          ? null
          : bucket.weightedResponseMs / bucket.latencyChecks,
      p95Ms: bucket.p95Ms,
    });
  }
  series.sort(
    (left, right) => new Date(left.t).getTime() - new Date(right.t).getTime(),
  );
  return {
    totalChecks,
    failedChecks: totalChecks - successChecks,
    avgMs: latencyChecks === 0 ? null : weightedResponseMs / latencyChecks,
    // Stored per-bucket p95s cannot be re-aggregated exactly; use their maximum.
    p95Ms,
    series,
  };
}

/**
 * Returns cached or aggregated uptime, latency, incident, and chart statistics.
 */
export async function getMonitorStats(
  ownerId: string,
  monitorId: string,
  rangeName: StatsRange,
): Promise<MonitorStatsResponse> {
  const monitor = await checkResultService.getOwnedMonitor(ownerId, monitorId);
  const cacheKey = `${monitor._id.toString()}:${rangeName}`;
  const nowMs = Date.now();
  // Stats are cached for 15 seconds; expired entries are naturally replaced on access.
  const cached = getCachedStats(cacheKey, nowMs);
  if (cached) return cached;

  const percentileSupported = await detectMongoPercentileSupport();
  const range = resolveRange(rangeName, new Date(nowMs));
  let totalChecks: number;
  let failedChecks: number;
  let avgMs: number | null;
  let p95Ms: number | null;
  let seriesBuckets: RawSeriesBucket[];
  if (rangeName === "24h") {
    const pipeline = buildStatsPipeline(
      monitor._id,
      range.from,
      range.to,
      range.bucketUnit,
      range.bucketSize,
      percentileSupported,
    );
    const [facets] = await withFriendlyTimeout(() =>
      CheckResult.aggregate<RawStatsFacet>(pipeline)
        .allowDiskUse(false)
        .option({ maxTimeMS: 5000 })
        .exec(),
    );
    const overall = facets?.overall[0];
    const fallbackPercentiles = percentileSupported
      ? null
      : await getFallbackPercentiles(monitor._id, range);
    totalChecks = overall?.totalChecks ?? 0;
    failedChecks = overall?.failedChecks ?? 0;
    avgMs = overall?.avgMs ?? null;
    p95Ms = fallbackPercentiles?.overall ?? percentileValue(overall?.p95Values);
    seriesBuckets = (facets?.series ?? []).map((bucket) => ({
      t: bucket.t,
      total: bucket.total,
      failed: bucket.failed,
      avgMs: bucket.avgMs ?? null,
      p95Ms:
        fallbackPercentiles?.byBucket.get(bucket.t.toISOString()) ??
        percentileValue(bucket.p95Values),
    }));
  } else {
    const rolledStats = await getRollupBackedStats(
      monitor._id,
      rangeName,
      range,
      percentileSupported,
    );
    totalChecks = rolledStats.totalChecks;
    failedChecks = rolledStats.failedChecks;
    avgMs = rolledStats.avgMs;
    p95Ms = rolledStats.p95Ms;
    seriesBuckets = rolledStats.series;
  }
  const incidentsInRange = await withFriendlyTimeout(() =>
    Incident.countDocuments({
      monitor: monitor._id,
      startedAt: { $gte: range.from, $lte: range.to },
    })
      .maxTimeMS(5000)
      .exec(),
  );
  const stats: MonitorStatsResponse = {
    range: rangeName,
    from: range.from.toISOString(),
    to: range.to.toISOString(),
    uptimePct: calculateUptimePct(totalChecks, failedChecks),
    avgMs,
    p95Ms,
    totalChecks,
    failedChecks,
    incidentsInRange,
    series: fillMissingBuckets(range, seriesBuckets),
  };
  cacheStats(cacheKey, stats, nowMs);
  return stats;
}

/**
 * Returns owner-scoped monitor counts and average 30-day uptime in one pipeline.
 */
export async function getMonitorSummary(ownerId: string) {
  if (!Types.ObjectId.isValid(ownerId)) {
    throw new HttpError(401, "Authentication required.");
  }
  const from = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const to = new Date();
  const pipeline: PipelineStage[] = [
    { $match: { owner: new Types.ObjectId(ownerId) } },
    {
      $lookup: {
        from: CheckResult.collection.name,
        localField: "_id",
        foreignField: "monitor",
        pipeline: [
          { $match: { checkedAt: { $gte: from, $lte: to } } },
          {
            $group: {
              _id: null,
              total: { $sum: 1 },
              successful: { $sum: { $cond: ["$success", 1, 0] } },
            },
          },
        ],
        as: "uptime",
      },
    },
    {
      $set: {
        checkTotal: { $ifNull: [{ $arrayElemAt: ["$uptime.total", 0] }, 0] },
        checkSuccess: {
          $ifNull: [{ $arrayElemAt: ["$uptime.successful", 0] }, 0],
        },
        statusBucket: {
          $cond: [
            {
              $or: [
                { $eq: ["$isPaused", true] },
                { $eq: ["$status", "paused"] },
              ],
            },
            "paused",
            "$status",
          ],
        },
      },
    },
    {
      $set: {
        uptimePct: {
          $cond: [
            { $gt: ["$checkTotal", 0] },
            { $multiply: [{ $divide: ["$checkSuccess", "$checkTotal"] }, 100] },
            null,
          ],
        },
      },
    },
    {
      $group: {
        _id: null,
        total: { $sum: 1 },
        up: { $sum: { $cond: [{ $eq: ["$statusBucket", "up"] }, 1, 0] } },
        down: { $sum: { $cond: [{ $eq: ["$statusBucket", "down"] }, 1, 0] } },
        degraded: {
          $sum: { $cond: [{ $eq: ["$statusBucket", "degraded"] }, 1, 0] },
        },
        paused: {
          $sum: { $cond: [{ $eq: ["$statusBucket", "paused"] }, 1, 0] },
        },
        pending: {
          $sum: { $cond: [{ $eq: ["$statusBucket", "pending"] }, 1, 0] },
        },
        avgUptimePct30d: { $avg: "$uptimePct" },
      },
    },
    {
      $project: {
        _id: 0,
        total: 1,
        up: 1,
        down: 1,
        degraded: 1,
        paused: 1,
        pending: 1,
        avgUptimePct30d: 1,
      },
    },
  ];
  const [summary] = await withFriendlyTimeout(() =>
    Monitor.aggregate<RawSummaryRow>(pipeline)
      .allowDiskUse(false)
      .option({ maxTimeMS: 5000 })
      .exec(),
  );
  if (!summary) {
    return {
      total: 0,
      up: 0,
      down: 0,
      degraded: 0,
      paused: 0,
      pending: 0,
      avgUptimePct30d: null,
    };
  }
  return {
    ...summary,
    avgUptimePct30d:
      summary.avgUptimePct30d === null
        ? null
        : roundToOneDecimal(summary.avgUptimePct30d),
  };
}

/**
 * Aggregates the last 24 hours of owned monitor results in one database query.
 */
export async function getMonitorSparklines(
  ownerId: string,
  requestedIds: readonly string[],
) {
  if (!Types.ObjectId.isValid(ownerId)) {
    throw new HttpError(401, "Authentication required.");
  }
  const uniqueIds = [...new Set(requestedIds)];
  const ownedMonitors = await Monitor.find({
    owner: new Types.ObjectId(ownerId),
    _id: { $in: uniqueIds.map((id) => new Types.ObjectId(id)) },
  })
    .select("_id")
    .lean();
  const ownedIds = ownedMonitors.map((monitor) => monitor._id);
  if (ownedIds.length === 0) return { items: [] };

  const from = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const to = new Date();
  const pipeline: PipelineStage[] = [
    {
      $match: {
        monitor: { $in: ownedIds },
        checkedAt: { $gte: from, $lte: to },
      },
    },
    { $sort: { monitor: 1, checkedAt: -1 } },
    {
      $group: {
        _id: "$monitor",
        samples: {
          $push: {
            responseMs: { $ifNull: ["$responseMs", null] },
            success: "$success",
          },
        },
      },
    },
    { $project: { samples: { $slice: ["$samples", 20] } } },
  ];
  const rows = await withFriendlyTimeout(() =>
    CheckResult.aggregate<RawSparklineRow>(pipeline)
      .allowDiskUse(false)
      .option({ maxTimeMS: 5000 })
      .exec(),
  );
  const groups: SparklineGroup[] = rows.map((row) => ({
    monitorId: row._id.toString(),
    samples: row.samples,
  }));
  return {
    items: reshapeSparklines(
      ownedIds.map((id) => id.toString()),
      groups,
    ),
  };
}
