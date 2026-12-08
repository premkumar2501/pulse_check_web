import { Types, type PipelineStage } from "mongoose";
import { CheckResult } from "../models/checkResult.model.js";
import { Monitor } from "../models/monitor.model.js";
import { Rollup } from "../models/rollup.model.js";
import { percentile } from "../utils/percentile.js";
import {
  DAY_MS,
  HOUR_MS,
  dayBucketStart,
  hourlyBucketStarts,
  mergeHourlyRollups,
} from "../utils/buckets.js";
import { detectMongoPercentileSupport } from "../utils/mongoCapabilities.js";

interface RawHourlyRollup {
  _id: Types.ObjectId;
  totalChecks: number;
  successChecks: number;
  successfulResponseSamples: number;
  avgMs: number | null;
  minMs: number;
  maxMs: number;
  p95Values?: (number | null)[];
}

interface MonitorRollupInfo {
  _id: Types.ObjectId;
  owner: Types.ObjectId;
  intervalSec: number;
}

interface HourlyDocument {
  monitor: Types.ObjectId;
  owner: Types.ObjectId;
  totalChecks: number;
  successChecks: number;
  avgMs: number | null;
  minMs: number | null;
  maxMs: number | null;
  p95Ms: number | null;
  downtimeSec: number;
}

interface RollupResult {
  bucketStart: Date;
  monitors: number;
  upserted: number;
  modified: number;
}

function isMaxTimeError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const record = error as Record<string, unknown>;
  return (
    record.code === 50 ||
    record.codeName === "MaxTimeMSExpired" ||
    (error instanceof Error && /time limit/i.test(error.message))
  );
}

async function withRollupTimeout<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error: unknown) {
    if (isMaxTimeError(error)) {
      throw new Error("Rollup aggregation exceeded its 5-second time limit.");
    }
    throw error;
  }
}

async function getFallbackPercentiles(
  monitorIds: readonly Types.ObjectId[],
  from: Date,
  to: Date,
): Promise<Map<string, number | null>> {
  const values = new Map<string, number | null>();
  for (const monitorId of monitorIds) {
    const samples = await withRollupTimeout(() =>
      CheckResult.find({
        monitor: monitorId,
        checkedAt: { $gte: from, $lt: to },
        success: true,
      })
        .select("responseMs -_id")
        .sort({ checkedAt: -1 })
        .limit(50_000)
        .maxTimeMS(5000)
        .lean(),
    );
    const responseTimes = samples
      .map((sample) => sample.responseMs)
      .filter((responseMs): responseMs is number => typeof responseMs === "number");
    values.set(
      monitorId.toString(),
      responseTimes.length === 0 ? null : percentile(responseTimes, 95),
    );
  }
  return values;
}

/**
 * Aggregates one UTC hour across all monitors and upserts each monitor rollup.
 */
export async function rollupHour(hourStart: Date): Promise<RollupResult> {
  const bucketStart = new Date(hourStart);
  if (bucketStart.getTime() !== new Date(
    Date.UTC(
      bucketStart.getUTCFullYear(),
      bucketStart.getUTCMonth(),
      bucketStart.getUTCDate(),
      bucketStart.getUTCHours(),
    ),
  ).getTime()) {
    throw new RangeError("hourStart must be aligned to a UTC hour.");
  }

  const hourEnd = new Date(bucketStart.getTime() + HOUR_MS);
  const percentileSupported = await detectMongoPercentileSupport();
  const successfulResponseMs = {
    $cond: [
      {
        $and: [
          { $eq: ["$success", true] },
          { $isNumber: "$responseMs" },
        ],
      },
      "$responseMs",
      null,
    ],
  };
  const successfulResponseTime = {
    $and: [
      { $eq: ["$success", true] },
      { $isNumber: "$responseMs" },
    ],
  };
  const percentileFields = percentileSupported
    ? {
        p95Values: {
          $percentile: {
            input: successfulResponseMs,
            p: [0.95],
            method: "approximate",
          },
        },
      }
    : {};
  const pipeline: PipelineStage[] = [
    // Only observed checks form rollups; missing buckets are not synthetic failures.
    { $match: { checkedAt: { $gte: bucketStart, $lt: hourEnd } } },
    {
      $group: {
        _id: "$monitor",
        totalChecks: { $sum: 1 },
        successChecks: { $sum: { $cond: ["$success", 1, 0] } },
        successfulResponseSamples: {
          $sum: { $cond: [successfulResponseTime, 1, 0] },
        },
        avgMs: { $avg: successfulResponseMs },
        minMs: {
          $min: {
            $cond: [successfulResponseTime, "$responseMs", Number.MAX_VALUE],
          },
        },
        maxMs: {
          $max: { $cond: [successfulResponseTime, "$responseMs", -1] },
        },
        ...percentileFields,
      },
    },
  ];
  const grouped = await withRollupTimeout(() =>
    CheckResult.aggregate<RawHourlyRollup>(pipeline)
      .allowDiskUse(false)
      .option({ maxTimeMS: 5000 })
      .exec(),
  );
  if (grouped.length === 0) {
    return { bucketStart, monitors: 0, upserted: 0, modified: 0 };
  }

  const monitorIds = grouped.map((row) => row._id);
  const monitors = await Monitor.find({ _id: { $in: monitorIds } })
    .select("_id owner intervalSec")
    .maxTimeMS(5000)
    .lean<MonitorRollupInfo[]>();
  const monitorById = new Map(
    monitors.map((monitor) => [monitor._id.toString(), monitor]),
  );
  const fallbackPercentiles = percentileSupported
    ? null
    : await getFallbackPercentiles(monitorIds, bucketStart, hourEnd);

  const docs: HourlyDocument[] = [];
  for (const row of grouped) {
    const monitor = monitorById.get(row._id.toString());
    if (!monitor) continue;
    const p95Ms = percentileSupported
      ? (row.p95Values?.[0] ?? null)
      : (fallbackPercentiles?.get(row._id.toString()) ?? null);
    docs.push({
      monitor: monitor._id,
      owner: monitor.owner,
      totalChecks: row.totalChecks,
      successChecks: row.successChecks,
      avgMs: row.avgMs,
      minMs: row.successfulResponseSamples === 0 ? null : row.minMs,
      maxMs: row.successfulResponseSamples === 0 ? null : row.maxMs,
      p95Ms,
      // Estimated downtime is failed checks times the current monitor interval.
      downtimeSec: Math.min(
        60 * 60,
        (row.totalChecks - row.successChecks) * monitor.intervalSec,
      ),
    });
  }

  const operations = docs.map((doc) => ({
    updateOne: {
      filter: {
        monitor: doc.monitor,
        granularity: "hour" as const,
        bucketStart,
      },
      update: {
        $set: {
          ...doc,
          granularity: "hour" as const,
          bucketStart,
          uptimePct:
            doc.totalChecks === 0
              ? null
              : Math.round((doc.successChecks / doc.totalChecks) * 1000) / 10,
          computedAt: new Date(),
        },
      },
      upsert: true,
    },
  }));
  const result =
    operations.length === 0
      ? null
      : await Rollup.bulkWrite(operations, { ordered: false });

  return {
    bucketStart,
    monitors: docs.length,
    upserted: result?.upsertedCount ?? 0,
    modified: result?.modifiedCount ?? 0,
  };
}

/**
 * Builds one UTC daily rollup only from its existing hourly rollups.
 */
export async function rollupDay(dayStart: Date): Promise<RollupResult> {
  const bucketStart = dayBucketStart(dayStart);
  if (bucketStart.getTime() !== dayStart.getTime()) {
    throw new RangeError("dayStart must be aligned to 00:00 UTC.");
  }
  const nextDay = new Date(bucketStart.getTime() + DAY_MS);
  const hours = await Rollup.find({
    granularity: "hour",
    bucketStart: { $gte: bucketStart, $lt: nextDay },
  })
    .select(
      "monitor owner totalChecks successChecks avgMs minMs maxMs p95Ms downtimeSec -_id",
    )
    .maxTimeMS(5000)
    .lean();
  const grouped = new Map<string, HourlyDocument[]>();
  for (const hour of hours) {
    const monitorId = hour.monitor.toString();
    const monitorHours = grouped.get(monitorId) ?? [];
    monitorHours.push({
      monitor: hour.monitor,
      owner: hour.owner,
      totalChecks: hour.totalChecks,
      successChecks: hour.successChecks,
      avgMs: hour.avgMs ?? null,
      minMs: hour.minMs ?? null,
      maxMs: hour.maxMs ?? null,
      p95Ms: hour.p95Ms ?? null,
      downtimeSec: hour.downtimeSec,
    });
    grouped.set(monitorId, monitorHours);
  }

  const operations = [];
  for (const monitorHours of grouped.values()) {
    const first = monitorHours[0];
    if (!first) continue;
    const metrics = mergeHourlyRollups(monitorHours);
    if (!metrics) continue;
    operations.push({
      updateOne: {
        filter: {
          monitor: first.monitor,
          granularity: "day" as const,
          bucketStart,
        },
        update: {
          $set: {
            monitor: first.monitor,
            owner: first.owner,
            granularity: "day" as const,
            bucketStart,
            ...metrics,
            computedAt: new Date(),
          },
        },
        upsert: true,
      },
    });
  }
  const result =
    operations.length === 0
      ? null
      : await Rollup.bulkWrite(operations, { ordered: false });
  return {
    bucketStart,
    monitors: grouped.size,
    upserted: result?.upsertedCount ?? 0,
    modified: result?.modifiedCount ?? 0,
  };
}

const BATCH_SIZE = 4;
const BATCH_PAUSE_MS = 250;

async function processBuckets(
  buckets: readonly Date[],
  process: (bucket: Date) => Promise<RollupResult>,
): Promise<{ bucketsProcessed: number; monitorsProcessed: number }> {
  let monitorsProcessed = 0;
  for (let index = 0; index < buckets.length; index += 1) {
    const result = await process(buckets[index]!);
    monitorsProcessed += result.monitors;
    if (
      (index + 1) % BATCH_SIZE === 0 &&
      index + 1 < buckets.length
    ) {
      await new Promise<void>((resolve) =>
        setTimeout(resolve, BATCH_PAUSE_MS),
      );
    }
  }
  return { bucketsProcessed: buckets.length, monitorsProcessed };
}

function dateKey(value: Date): number {
  return value.getTime();
}

/**
 * Repairs missing hourly buckets from the previous 48 hours and daily buckets
 * from the previous 7 completed days, with brief pauses between small batches.
 */
export async function backfillRollups(
  now = new Date(),
): Promise<{ bucketsProcessed: number; monitorsProcessed: number }> {
  const currentHour = new Date(
    Date.UTC(
      now.getUTCFullYear(),
      now.getUTCMonth(),
      now.getUTCDate(),
      now.getUTCHours(),
    ),
  );
  const expectedHours = hourlyBucketStarts(
    new Date(currentHour.getTime() - 48 * HOUR_MS),
    currentHour,
  );
  const existingHours = await Rollup.distinct("bucketStart", {
    granularity: "hour",
    bucketStart: { $in: expectedHours },
  }).maxTimeMS(5000);
  const existingHourTimes = new Set(
    existingHours.map((value) => new Date(value).getTime()),
  );
  const missingHours = expectedHours.filter(
    (bucket) => !existingHourTimes.has(dateKey(bucket)),
  );
  const hourlyResults = await processBuckets(missingHours, rollupHour);

  const currentDay = dayBucketStart(now);
  const expectedDays = Array.from({ length: 7 }, (_, index) =>
    new Date(currentDay.getTime() - (7 - index) * DAY_MS),
  );
  const existingDays = await Rollup.distinct("bucketStart", {
    granularity: "day",
    bucketStart: { $in: expectedDays },
  }).maxTimeMS(5000);
  const existingDayTimes = new Set(
    existingDays.map((value) => new Date(value).getTime()),
  );
  const missingDays = expectedDays.filter(
    (bucket) => !existingDayTimes.has(dateKey(bucket)),
  );
  const dailyResults = await processBuckets(missingDays, rollupDay);
  return {
    bucketsProcessed:
      hourlyResults.bucketsProcessed + dailyResults.bucketsProcessed,
    monitorsProcessed:
      hourlyResults.monitorsProcessed + dailyResults.monitorsProcessed,
  };
}

/**
 * Backfills inclusive UTC dates after validating the 120-day command bound.
 */
export async function backfillRollupsRange(
  from: Date,
  to: Date,
): Promise<{ bucketsProcessed: number; monitorsProcessed: number }> {
  const firstDay = dayBucketStart(from);
  const lastDay = dayBucketStart(to);
  if (
    !Number.isFinite(firstDay.getTime()) ||
    !Number.isFinite(lastDay.getTime())
  ) {
    throw new RangeError("Backfill dates must be valid.");
  }
  const dayCount = Math.floor((lastDay.getTime() - firstDay.getTime()) / DAY_MS) + 1;
  if (dayCount < 1 || dayCount > 120) {
    throw new RangeError("Manual rollup backfills must cover 1 to 120 days.");
  }

  let bucketsProcessed = 0;
  let monitorsProcessed = 0;
  for (let dayIndex = 0; dayIndex < dayCount; dayIndex += 1) {
    const day = new Date(firstDay.getTime() + dayIndex * DAY_MS);
    const hours = Array.from({ length: 24 }, (_, hour) =>
      new Date(day.getTime() + hour * HOUR_MS),
    );
    const hourly = await processBuckets(hours, rollupHour);
    bucketsProcessed += hourly.bucketsProcessed;
    monitorsProcessed += hourly.monitorsProcessed;
    const daily = await rollupDay(day);
    bucketsProcessed += 1;
    monitorsProcessed += daily.monitors;
  }
  return { bucketsProcessed, monitorsProcessed };
}
