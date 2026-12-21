import type { MonitorFilters, MonitorStatus } from "./monitorApi";
import type { SparklinePoint } from "./checkResultsApi";

export interface SparklineCoordinate {
  x: number;
  y: number;
}

export interface SparklineGeometry {
  paths: string[];
  successMarkers: SparklineCoordinate[];
  failureMarkers: SparklineCoordinate[];
  valueCount: number;
}

export const DEFAULT_MONITOR_FILTERS: MonitorFilters = {
  page: 1,
  limit: 10,
  search: "",
  status: "",
  tag: "",
  sortBy: "createdAt",
  order: "desc",
};

const validStatuses: readonly MonitorStatus[] = [
  "pending",
  "up",
  "down",
  "degraded",
  "paused",
  "maintenance",
];

/** Scales valid response times independently into the SVG vertical range; nulls remain gaps. */
export function scaleSparklineValues(
  values: readonly (number | null)[],
  height = 28,
  padding = 3,
): Array<number | null> {
  const finite = values.filter(
    (value): value is number => value !== null && Number.isFinite(value),
  );
  if (finite.length === 0) return values.map(() => null);
  const minimum = Math.min(...finite);
  const maximum = Math.max(...finite);
  const usableHeight = Math.max(0, height - padding * 2);
  return values.map((value) => {
    if (value === null || !Number.isFinite(value)) return null;
    if (minimum === maximum) return height / 2;
    return padding + ((maximum - value) / (maximum - minimum)) * usableHeight;
  });
}

/** Builds separate paths around missing samples, plus distinct markers for successful and failed checks. */
export function buildSparklineGeometry(
  points: readonly SparklinePoint[],
  width = 96,
  height = 28,
  padding = 3,
): SparklineGeometry {
  const values = points.map((point) =>
    point.responseMs !== null &&
    Number.isFinite(point.responseMs) &&
    point.responseMs >= 0
      ? point.responseMs
      : null,
  );
  const yValues = scaleSparklineValues(values, height, padding);
  const denominator = Math.max(1, points.length - 1);
  const xAt = (index: number) =>
    points.length <= 1
      ? width / 2
      : padding + (index / denominator) * (width - padding * 2);
  const paths: string[] = [];
  const successMarkers: SparklineCoordinate[] = [];
  const failureMarkers: SparklineCoordinate[] = [];
  let current: SparklineCoordinate[] = [];
  points.forEach((point, index) => {
    const y = yValues[index];
    if (y === null || y === undefined) {
      if (current.length > 1)
        paths.push(
          current
            .map(
              (coordinate, position) =>
                `${position === 0 ? "M" : "L"}${coordinate.x.toFixed(2)},${coordinate.y.toFixed(2)}`,
            )
            .join(" "),
        );
      current = [];
      return;
    }
    const coordinate = { x: xAt(index), y };
    current.push(coordinate);
    if (point.success) successMarkers.push(coordinate);
    else failureMarkers.push(coordinate);
  });
  if (current.length > 1)
    paths.push(
      current
        .map(
          (coordinate, position) =>
            `${position === 0 ? "M" : "L"}${coordinate.x.toFixed(2)},${coordinate.y.toFixed(2)}`,
        )
        .join(" "),
    );
  return {
    paths,
    successMarkers,
    failureMarkers,
    valueCount: values.filter((value) => value !== null).length,
  };
}

/** Builds a concise screen-reader description from numeric samples and failed-check flags. */
export function sparklineTextAlternative(
  points: readonly SparklinePoint[],
): string {
  const values = points.flatMap((point) =>
    point.responseMs !== null && Number.isFinite(point.responseMs)
      ? [point.responseMs]
      : [],
  );
  const failures = points.filter((point) => !point.success).length;
  if (values.length === 0)
    return `Response time, last 24 hours: no response data, ${failures} failed ${failures === 1 ? "check" : "checks"}`;
  const average = Math.round(
    values.reduce((total, value) => total + value, 0) / values.length,
  );
  const highest = Math.round(Math.max(...values));
  return `Response time, last 24 hours: average ${average} ms, highest ${highest} ms, ${failures} failed ${failures === 1 ? "check" : "checks"}`;
}

export function formatOverviewRelativeTime(
  value?: string,
  now = Date.now(),
): string {
  if (!value) return "Not checked yet";
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return "Not checked yet";
  const difference = timestamp - now;
  const seconds = Math.round(Math.abs(difference) / 1000);
  if (seconds < 5 && difference <= 0) return "just now";
  const units: Array<[number, string]> = [
    [86_400, "d"],
    [3_600, "h"],
    [60, "m"],
    [1, "s"],
  ];
  const [unitSeconds, label] =
    units.find(([unit]) => seconds >= unit) ?? units[units.length - 1];
  const amount = Math.max(1, Math.floor(seconds / unitSeconds));
  return difference > 0 ? `in ${amount}${label}` : `${amount}${label} ago`;
}

export function formatMonitorInterval(seconds: number): string {
  if (seconds % 3600 === 0) return `Every ${seconds / 3600} hr`;
  if (seconds % 60 === 0) return `${seconds / 60} min`;
  return `${seconds} sec`;
}

export function formatAverageUptime(value: number | null | undefined): string {
  return typeof value === "number" && Number.isFinite(value)
    ? `${value.toFixed(2)}%`
    : "No data";
}

export function combinePausedMaintenance(
  paused: number | undefined,
  maintenance: number | undefined,
): number {
  return (paused ?? 0) + (maintenance ?? 0);
}

/** Reads the supported table filters from the current URL query string. */
export function filtersFromQuery(params: URLSearchParams): MonitorFilters {
  const pageValue = Number(params.get("page"));
  const limitValue = Number(params.get("limit"));
  const status = params.get("status") ?? "";
  const sortBy = params.get("sortBy") ?? "createdAt";
  const order = params.get("order") ?? "desc";
  return {
    page: Number.isInteger(pageValue) && pageValue > 0 ? pageValue : 1,
    limit: [10, 20].includes(limitValue) ? limitValue : 10,
    search: params.get("search") ?? "",
    status: validStatuses.includes(status as MonitorStatus)
      ? (status as MonitorStatus)
      : "",
    tag: params.get("tag") ?? "",
    sortBy: ["name", "createdAt", "status"].includes(sortBy)
      ? (sortBy as MonitorFilters["sortBy"])
      : "createdAt",
    order: order === "asc" ? "asc" : "desc",
  };
}

export function monitorHost(url: string): string | null {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}
