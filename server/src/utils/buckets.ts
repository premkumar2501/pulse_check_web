export const HOUR_MS = 60 * 60 * 1000;
export const DAY_MS = 24 * HOUR_MS;

export interface RollupMetrics {
  totalChecks: number;
  successChecks: number;
  avgMs: number | null;
  minMs: number | null;
  maxMs: number | null;
  p95Ms: number | null;
  downtimeSec: number;
}

export interface DailyRollupMetrics extends RollupMetrics {
  uptimePct: number | null;
}

/** Returns the containing UTC hour boundary. */
export function hourBucketStart(value: Date): Date {
  return new Date(
    Date.UTC(
      value.getUTCFullYear(),
      value.getUTCMonth(),
      value.getUTCDate(),
      value.getUTCHours(),
    ),
  );
}

/** Returns the containing UTC day boundary. */
export function dayBucketStart(value: Date): Date {
  return new Date(
    Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()),
  );
}

/** Converts successful hourly observations into a daily rollup. */
export function mergeHourlyRollups(
  hours: readonly RollupMetrics[],
): DailyRollupMetrics | null {
  if (hours.length === 0) return null;

  const totalChecks = hours.reduce((sum, hour) => sum + hour.totalChecks, 0);
  const successChecks = hours.reduce(
    (sum, hour) => sum + hour.successChecks,
    0,
  );
  const weightedResponseMs = hours.reduce(
    (sum, hour) =>
      sum +
      (hour.avgMs === null ? 0 : hour.avgMs * hour.successChecks),
    0,
  );
  const minValues = hours.flatMap((hour) =>
    hour.minMs === null ? [] : [hour.minMs],
  );
  const maxValues = hours.flatMap((hour) =>
    hour.maxMs === null ? [] : [hour.maxMs],
  );
  const p95Values = hours.flatMap((hour) =>
    hour.p95Ms === null ? [] : [hour.p95Ms],
  );
  const uptimePct =
    totalChecks === 0
      ? null
      : Math.round((successChecks / totalChecks) * 1000) / 10;

  return {
    totalChecks,
    successChecks,
    uptimePct,
    avgMs:
      successChecks === 0 ? null : weightedResponseMs / successChecks,
    minMs: minValues.length === 0 ? null : Math.min(...minValues),
    maxMs: maxValues.length === 0 ? null : Math.max(...maxValues),
    // A daily p95 is intentionally approximated by the maximum hourly p95.
    p95Ms: p95Values.length === 0 ? null : Math.max(...p95Values),
    downtimeSec: Math.min(
      DAY_MS / 1000,
      hours.reduce((sum, hour) => sum + hour.downtimeSec, 0),
    ),
  };
}

/** Returns each UTC hour in the half-open interval [from, to). */
export function hourlyBucketStarts(from: Date, to: Date): Date[] {
  const result: Date[] = [];
  for (
    let timestamp = hourBucketStart(from).getTime();
    timestamp < to.getTime();
    timestamp += HOUR_MS
  ) {
    result.push(new Date(timestamp));
  }
  return result;
}

/** Returns each UTC day in the half-open interval [from, to). */
export function dailyBucketStarts(from: Date, to: Date): Date[] {
  const result: Date[] = [];
  for (
    let timestamp = dayBucketStart(from).getTime();
    timestamp < to.getTime();
    timestamp += DAY_MS
  ) {
    result.push(new Date(timestamp));
  }
  return result;
}
