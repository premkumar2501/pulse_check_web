export interface TimeInterval {
  start: Date;
  end: Date;
}

export type MaintenanceWindowStatus = "upcoming" | "active" | "completed";

export interface MaintenanceWindowInterval {
  startsAt: Date;
  endsAt: Date;
}

/** Returns whether two half-open intervals overlap. */
export function overlaps(a: TimeInterval, b: TimeInterval): boolean {
  return a.start < b.end && b.start < a.end;
}

/** Sorts intervals and merges overlapping or touching intervals. */
export function mergeIntervals(
  intervals: readonly TimeInterval[],
): TimeInterval[] {
  const sorted = intervals
    .map((interval) => ({
      start: new Date(interval.start),
      end: new Date(interval.end),
    }))
    .sort((left, right) => left.start.getTime() - right.start.getTime());
  const merged: TimeInterval[] = [];

  for (const interval of sorted) {
    const previous = merged[merged.length - 1];
    if (!previous || interval.start > previous.end) {
      merged.push(interval);
      continue;
    }
    if (interval.end > previous.end) previous.end = interval.end;
  }
  return merged;
}

/** Returns whether now is within the half-open interval [start, end). */
export function isWithin(interval: TimeInterval, now: Date): boolean {
  return interval.start <= now && now < interval.end;
}

/** Derives the lifecycle state of a window at the supplied instant. */
export function getWindowStatus(
  window: MaintenanceWindowInterval,
  now: Date,
): MaintenanceWindowStatus {
  if (now < window.startsAt) return "upcoming";
  if (now < window.endsAt) return "active";
  return "completed";
}

/** Applies the immutable-field and end-time rules for an active window. */
export function canEditWindow(
  status: MaintenanceWindowStatus,
  updates: Readonly<Record<string, unknown>>,
  now: Date,
): boolean {
  if (status === "completed") return false;
  if (status === "upcoming") return true;

  const allowedFields = new Set(["title", "description", "endsAt"]);
  if (Object.keys(updates).some((field) => !allowedFields.has(field))) {
    return false;
  }
  const endsAt = updates.endsAt;
  return !(endsAt instanceof Date) || endsAt > now;
}
