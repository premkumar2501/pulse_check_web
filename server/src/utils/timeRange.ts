export type StatsRange = "24h" | "7d" | "30d" | "90d";
export type BucketUnit = "hour" | "day";

export interface ResolvedRange {
  from: Date;
  to: Date;
  bucketUnit: BucketUnit;
  bucketSize: number;
}

export interface RawSeriesBucket {
  t: Date | string;
  total: number;
  failed: number;
  avgMs: number | null;
  p95Ms: number | null;
}

export interface SeriesPoint {
  t: string;
  total: number;
  failed: number;
  successRate: number | null;
  avgMs: number | null;
  p95Ms: number | null;
}

export interface SparklineSample {
  responseMs: number | null;
  success: boolean;
}

export interface SparklineGroup {
  monitorId: string;
  samples: readonly SparklineSample[];
}

export interface SparklineResult {
  monitorId: string;
  points: SparklineSample[];
}

const rangeMilliseconds: Record<StatsRange, number> = {
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
  "90d": 90 * 24 * 60 * 60 * 1000,
};

const bucketConfiguration: Record<
  StatsRange,
  { bucketUnit: BucketUnit; bucketSize: number }
> = {
  "24h": { bucketUnit: "hour", bucketSize: 1 },
  "7d": { bucketUnit: "hour", bucketSize: 6 },
  "30d": { bucketUnit: "day", bucketSize: 1 },
  "90d": { bucketUnit: "day", bucketSize: 1 },
};

/** Resolves a rolling range using absolute UTC timestamps and UTC bucket units. */
export function resolveRange(range: StatsRange, now = new Date()): ResolvedRange {
  const config = bucketConfiguration[range];
  return {
    from: new Date(now.getTime() - rangeMilliseconds[range]),
    to: new Date(now.getTime()),
    bucketUnit: config.bucketUnit,
    bucketSize: config.bucketSize,
  };
}

/** Returns the UTC start instant for the bucket containing `date`. */
export function getBucketStart(
  date: Date,
  bucketUnit: BucketUnit,
  bucketSize: number,
): Date {
  const widthMs =
    bucketUnit === "hour"
      ? bucketSize * 60 * 60 * 1000
      : bucketSize * 24 * 60 * 60 * 1000;
  return new Date(Math.floor(date.getTime() / widthMs) * widthMs);
}

export function roundToOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Returns percentage uptime, or null when the monitor has no checks. */
export function calculateUptimePct(
  totalChecks: number,
  failedChecks: number,
): number | null {
  if (totalChecks === 0) return null;
  return roundToOneDecimal(
    ((totalChecks - failedChecks) / totalChecks) * 100,
  );
}

/** Adds empty UTC bucket points and computes success rate from bucket counts. */
export function fillMissingBuckets(
  range: ResolvedRange,
  buckets: readonly RawSeriesBucket[],
): SeriesPoint[] {
  if (range.from.getTime() > range.to.getTime()) return [];

  const byTime = new Map(
    buckets.map((bucket) => [
      new Date(bucket.t).toISOString(),
      bucket,
    ]),
  );
  const first = getBucketStart(
    range.from,
    range.bucketUnit,
    range.bucketSize,
  );
  const last = getBucketStart(range.to, range.bucketUnit, range.bucketSize);
  const widthMs =
    range.bucketUnit === "hour"
      ? range.bucketSize * 60 * 60 * 1000
      : range.bucketSize * 24 * 60 * 60 * 1000;
  const points: SeriesPoint[] = [];

  for (
    let timestamp = first.getTime();
    timestamp <= last.getTime();
    timestamp += widthMs
  ) {
    const t = new Date(timestamp).toISOString();
    const bucket = byTime.get(t);
    if (!bucket) {
      points.push({
        t,
        total: 0,
        failed: 0,
        successRate: null,
        avgMs: null,
        p95Ms: null,
      });
      continue;
    }

    points.push({
      t,
      total: bucket.total,
      failed: bucket.failed,
      successRate:
        bucket.total === 0
          ? null
          : roundToOneDecimal(
              ((bucket.total - bucket.failed) / bucket.total) * 100,
            ),
      avgMs: bucket.avgMs,
      p95Ms: bucket.p95Ms,
    });
  }
  return points;
}

/** Shapes grouped sparkline samples into oldest-to-newest monitor points. */
export function reshapeSparklines(
  monitorIds: readonly string[],
  groups: readonly SparklineGroup[],
): SparklineResult[] {
  const samplesByMonitor = new Map(
    groups.map((group) => [group.monitorId, group.samples]),
  );
  return monitorIds.map((monitorId) => ({
    monitorId,
    points: [...(samplesByMonitor.get(monitorId) ?? [])].reverse(),
  }));
}
