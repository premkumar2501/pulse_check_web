import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  CheckResult,
  MonitorStats,
  StatsRange,
} from "../lib/checkResultsApi";
import {
  formatAbsoluteTime,
  formatCheckFailure,
  formatRelativeTime,
  normalizeSuccessRate,
} from "../lib/monitorFormatters";
import type { MonitorStatus } from "../lib/monitorApi";

const statusDetails: Record<
  MonitorStatus,
  { label: string; icon: string; classes: string }
> = {
  up: {
    label: "Up",
    icon: "✓",
    classes: "border-green-200 bg-green-50 text-green-800",
  },
  down: {
    label: "Down",
    icon: "!",
    classes: "border-red-200 bg-red-50 text-red-800",
  },
  degraded: {
    label: "Degraded",
    icon: "~",
    classes: "border-amber-200 bg-amber-50 text-amber-900",
  },
  pending: {
    label: "Pending",
    icon: "○",
    classes: "border-blue-200 bg-blue-50 text-blue-800",
  },
  paused: {
    label: "Paused",
    icon: "Ⅱ",
    classes: "border-slate-300 bg-slate-100 text-slate-800",
  },
  maintenance: {
    label: "Maintenance",
    icon: "◷",
    classes: "border-violet-200 bg-violet-50 text-violet-800",
  },
};

export function StatusBadge({ status }: { status: MonitorStatus }) {
  const details = statusDetails[status];
  return (
    <span
      className={`inline-flex min-h-8 items-center gap-2 rounded-full border px-3 text-sm font-semibold ${details.classes}`}
      aria-label={`Monitor status: ${details.label}`}
    >
      <span aria-hidden="true" className="font-bold">{details.icon}</span>
      {details.label}
    </span>
  );
}

export function StatCard({
  label,
  value,
  detail,
  loading,
}: {
  label: string;
  value: string;
  detail?: string;
  loading: boolean;
}) {
  return (
    <section
      className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
      aria-label={label}
    >
      <h2 className="text-sm font-medium text-slate-600">{label}</h2>
      {loading ? (
        <div className="mt-3 h-8 w-28 animate-pulse rounded bg-slate-100" aria-hidden="true" />
      ) : (
        <p className="mt-2 truncate text-2xl font-semibold tracking-tight text-slate-950">
          {value}
        </p>
      )}
      {detail && <p className="mt-2 truncate text-xs text-slate-500">{detail}</p>}
    </section>
  );
}

export function RangeTabs({
  value,
  onChange,
}: {
  value: StatsRange;
  onChange: (range: StatsRange) => void;
}) {
  const ranges: Array<{ value: StatsRange; label: string }> = [
    { value: "24h", label: "24 hours" },
    { value: "7d", label: "7 days" },
    { value: "30d", label: "30 days" },
  ];

  return (
    <div
      className="inline-flex min-h-11 rounded-lg border border-slate-200 bg-slate-50 p-1"
      role="tablist"
      aria-label="Statistics time range"
    >
      {ranges.map((range) => (
        <button
          key={range.value}
          type="button"
          role="tab"
          aria-selected={value === range.value}
          className={`min-h-11 rounded-md px-3 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
            value === range.value
              ? "bg-white text-blue-700 shadow-sm"
              : "text-slate-600 hover:text-slate-900"
          }`}
          onClick={() => onChange(range.value)}
        >
          {range.label}
        </button>
      ))}
    </div>
  );
}

export function ResponseTimeChart({
  stats,
  range,
  loading,
  error,
  onRetry,
}: {
  stats: MonitorStats | null;
  range: StatsRange;
  loading: boolean;
  error: string;
  onRetry: () => void;
}) {
  const series = stats?.series ?? [];
  const failedPoints = series.filter(
    (point) => normalizeSuccessRate(point.successRate) < 100,
  );
  const rangeLabel = range === "24h" ? "last 24 hours" : `last ${range}`;
  const summary = stats
    ? `Average ${Math.round(stats.avgMs)} ms, ${stats.failedChecks} failed checks in the ${rangeLabel}`
    : `Response time chart for the ${rangeLabel}`;

  return (
    <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-950">Response time</h2>
          <p className="mt-1 text-sm text-slate-500">Average response time over time</p>
        </div>
        {series.length > 0 && (
          <div className="flex items-center gap-4 text-xs text-slate-600">
            <span className="inline-flex items-center gap-2">
              <span className="h-0.5 w-4 bg-blue-600" aria-hidden="true" />
              Average response
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-red-700" aria-hidden="true" />
              Failed-check bucket
            </span>
          </div>
        )}
      </div>

      {error ? (
        <SectionError message={error} onRetry={onRetry} />
      ) : loading && !stats ? (
        <div className="mt-5 h-64 animate-pulse rounded-lg bg-slate-100" aria-label="Loading chart" />
      ) : series.length === 0 ? (
        <p className="flex h-64 items-center justify-center text-sm text-slate-500">
          No checks in this range yet.
        </p>
      ) : (
        <>
          <p className="sr-only">{summary}</p>
          <div
            className="mt-5 h-64 min-w-0"
            role="img"
            aria-label={summary}
          >
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={series} margin={{ top: 8, right: 12, bottom: 20, left: 8 }}>
                <CartesianGrid stroke="#e5e7eb" strokeDasharray="3 3" />
                <XAxis
                  dataKey="t"
                  tickFormatter={(value: string) =>
                    new Date(value).toLocaleTimeString([], {
                      hour: "numeric",
                      minute: "2-digit",
                    })
                  }
                  minTickGap={24}
                  tick={{ fill: "#475569", fontSize: 11 }}
                  label={{
                    value: "Time",
                    position: "insideBottom",
                    offset: -12,
                    fill: "#475569",
                    fontSize: 12,
                  }}
                />
                <YAxis
                  width={52}
                  tick={{ fill: "#475569", fontSize: 11 }}
                  label={{
                    value: "Response (ms)",
                    angle: -90,
                    position: "insideLeft",
                    fill: "#475569",
                    fontSize: 12,
                  }}
                />
                <Tooltip
                  labelFormatter={(value) => formatAbsoluteTime(String(value))}
                  formatter={(value) => [`${Number(value)} ms`, "Average response"]}
                />
                <Line
                  type="monotone"
                  dataKey="avgMs"
                  name="Average response"
                  stroke="#2563eb"
                  strokeWidth={2}
                  dot={{ r: 3, fill: "#2563eb", strokeWidth: 0 }}
                  activeDot={{ r: 5 }}
                />
                {failedPoints.map((point) => (
                  <ReferenceDot
                    key={point.t}
                    x={point.t}
                    y={point.avgMs}
                    r={5}
                    fill="#b91c1c"
                    stroke="#ffffff"
                    strokeWidth={2}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </section>
  );
}

function getBucketTitle(start: Date, range: StatsRange): string {
  if (range === "24h") {
    return start.toLocaleString([], {
      weekday: "short",
      hour: "numeric",
      minute: "2-digit",
    });
  }
  return start.toLocaleDateString([], {
    month: "short",
    day: "numeric",
  });
}

export function UptimeBar({
  stats,
  range,
  anchorTime,
  loading,
  error,
  onRetry,
}: {
  stats: MonitorStats | null;
  range: StatsRange;
  anchorTime: number;
  loading: boolean;
  error: string;
  onRetry: () => void;
}) {
  const segmentCount = range === "24h" ? 24 : range === "7d" ? 7 : 30;
  const unitMs = range === "24h" ? 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
  const latestBucketStart = Math.floor(anchorTime / unitMs) * unitMs;
  const startTime = latestBucketStart - (segmentCount - 1) * unitMs;
  const buckets = Array.from({ length: segmentCount }, (_, index) => {
    const start = new Date(startTime + index * unitMs);
    const end = startTime + (index + 1) * unitMs;
    const points = (stats?.series ?? []).filter((point) => {
      const time = Date.parse(point.t);
      return Number.isFinite(time) && time >= start.getTime() && time < end;
    });
    const uptime =
      points.length === 0
        ? null
        : points.reduce(
            (total, point) => total + normalizeSuccessRate(point.successRate),
            0,
          ) / points.length;
    return {
      start,
      uptime,
      title: getBucketTitle(start, range),
    };
  });

  return (
    <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-950">Uptime history</h2>
          <p className="mt-1 text-sm text-slate-500">
            Each segment represents {range === "24h" ? "one hour" : "one day"}
          </p>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600" aria-label="Uptime legend">
          <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-green-700" aria-hidden="true" />Healthy</span>
          <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-amber-600" aria-hidden="true" />Degraded</span>
          <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-red-700" aria-hidden="true" />Failures</span>
          <span><span className="mr-1 inline-block h-2.5 w-2.5 border border-slate-400" aria-hidden="true" />No checks</span>
        </div>
      </div>
      {error ? (
        <SectionError message={error} onRetry={onRetry} />
      ) : loading && !stats ? (
        <div className="mt-5 h-7 animate-pulse rounded bg-slate-100" aria-label="Loading uptime history" />
      ) : (
        <div
          className="mt-5 grid gap-1"
          style={{ gridTemplateColumns: `repeat(${segmentCount}, minmax(0, 1fr))` }}
          role="list"
          aria-label={`${segmentCount} uptime buckets`}
        >
          {buckets.map((bucket, index) => {
            const color =
              bucket.uptime === null
                ? "repeating-linear-gradient(135deg, #f8fafc, #f8fafc 3px, #cbd5e1 3px, #cbd5e1 5px)"
                : bucket.uptime >= 99
                  ? "#15803d"
                  : bucket.uptime >= 90
                    ? "#b45309"
                    : "#b91c1c";
            const uptimeLabel =
              bucket.uptime === null ? "No checks" : `${bucket.uptime.toFixed(1)}% uptime`;
            const label = `${bucket.title}: ${uptimeLabel}`;
            return (
              <span
                key={bucket.start.toISOString()}
                role="listitem"
                title={label}
                aria-label={label}
                className="h-7 min-w-0 rounded-sm border border-black/10"
                style={{ background: color }}
              >
                <span className="sr-only">{index + 1}: {label}</span>
              </span>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function CheckResultsTable({
  items,
  meta,
  loading,
  error,
  page,
  failedOnly,
  onPageChange,
  onFilterChange,
  onRetry,
}: {
  items: CheckResult[];
  meta: { page: number; totalPages: number; total: number };
  loading: boolean;
  error: string;
  page: number;
  failedOnly: boolean;
  onPageChange: (page: number) => void;
  onFilterChange: (failedOnly: boolean) => void;
  onRetry: () => void;
}) {
  return (
    <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-6">
        <div>
          <h2 className="text-base font-semibold text-slate-950">Recent checks</h2>
          <p className="mt-1 text-sm text-slate-500">{meta.total} results</p>
        </div>
        <div
          className="inline-flex min-h-11 rounded-lg border border-slate-200 bg-slate-50 p-1"
          role="group"
          aria-label="Filter check results"
        >
          {[false, true].map((failed) => (
            <button
              key={String(failed)}
              type="button"
              aria-pressed={failedOnly === failed}
              className={`min-h-11 rounded-md px-3 text-sm font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                failedOnly === failed
                  ? "bg-white text-blue-700 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
              onClick={() => onFilterChange(failed)}
            >
              {failed ? "Failed only" : "All"}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <div className="px-4 pb-5 sm:px-6">
          <SectionError message={error} onRetry={onRetry} />
        </div>
      ) : loading && items.length === 0 ? (
        <div className="space-y-3 px-4 pb-6 sm:px-6" aria-label="Loading check results">
          {Array.from({ length: 5 }, (_, index) => (
            <div key={index} className="h-10 animate-pulse rounded bg-slate-100" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <p className="px-4 pb-6 text-sm text-slate-500 sm:px-6">
          No checks yet. Waiting for the first scheduled check.
        </p>
      ) : (
        <>
          <div className="max-w-full overflow-x-auto">
            <table className="w-full min-w-[700px] border-collapse text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <tr>
                  <th scope="col" className="px-4 py-3">Time</th>
                  <th scope="col" className="px-4 py-3">Result</th>
                  <th scope="col" className="px-4 py-3">Status code</th>
                  <th scope="col" className="px-4 py-3">Response time</th>
                  <th scope="col" className="px-4 py-3">Error</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {items.map((item, index) => {
                  const failure = item.success
                    ? "—"
                    : formatCheckFailure(item.error, item.failedAssertion);
                  return (
                    <tr key={`${item.checkedAt}-${index}`} className="hover:bg-slate-50">
                      <td className="whitespace-nowrap px-4 py-3">
                        <time dateTime={item.checkedAt} title={formatAbsoluteTime(item.checkedAt)}>
                          {formatRelativeTime(item.checkedAt)}
                        </time>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span className={item.success ? "font-medium text-green-800" : "font-medium text-red-800"}>
                          <span aria-hidden="true" className="mr-1">{item.success ? "✓" : "!"}</span>
                          {item.success ? "Success" : "Failed"}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">{item.statusCode ?? "—"}</td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {item.responseMs === undefined ? "—" : `${item.responseMs} ms`}
                      </td>
                      <td className="max-w-[240px] px-4 py-3">
                        <span className="block truncate" title={failure}>{failure}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {meta.totalPages > 1 && (
            <div className="flex items-center justify-between gap-3 border-t border-slate-100 p-4 sm:px-6">
              <p className="text-sm text-slate-600">
                Page {page} of {meta.totalPages}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => onPageChange(page - 1)}
                  className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= meta.totalPages}
                  onClick={() => onPageChange(page + 1)}
                  className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}

export function SectionError({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div
      className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900"
      role="alert"
    >
      <span className="min-w-0 flex-1 break-words">{message}</span>
      <button
        type="button"
        onClick={onRetry}
        className="min-h-11 shrink-0 rounded-lg border border-red-300 bg-white px-4 font-semibold text-red-900 hover:bg-red-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
      >
        Retry
      </button>
    </div>
  );
}
