import {
  memo,
  useEffect,
  useMemo,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "@radix-ui/themes";
import type {
  MonitorSummary,
  SparklineMap,
  SparklinePoint,
} from "../lib/checkResultsApi";
import type { Monitor, MonitorFilters, MonitorStatus } from "../lib/monitorApi";
import { StatusBadge } from "./monitor-results";
import {
  buildSparklineGeometry,
  combinePausedMaintenance,
  formatAverageUptime,
  formatMonitorInterval,
  formatOverviewRelativeTime,
  monitorHost,
  sparklineTextAlternative,
} from "../lib/monitorOverviewHelpers";
import { formatAbsoluteTime } from "../lib/monitorFormatters";
import type { IncidentSummary } from "../lib/incidentApi";
import type { SslSummary } from "../lib/sslApi";

function statusCount(
  summary: MonitorSummary | null,
  key: "up" | "down" | "degraded",
): number {
  return summary?.[key] ?? 0;
}

export function SummaryCard({
  label,
  icon,
  value,
  active,
  pressed,
  onClick,
  title,
}: {
  label: string;
  icon: string;
  value: string | number;
  active?: boolean;
  pressed?: boolean;
  onClick?: () => void;
  title?: string;
}) {
  const contents = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-slate-700">{label}</span>
        <span aria-hidden="true" className="text-lg font-bold text-slate-700">
          {icon}
        </span>
      </div>
      <p className="mt-2 text-[28px] font-semibold leading-8 tracking-tight text-slate-950">
        {value}
      </p>
      {active && (
        <span className="mt-2 inline-flex min-h-6 items-center rounded-full border border-blue-700 bg-blue-50 px-2 text-xs font-bold text-blue-950">
          Filtered
        </span>
      )}
    </>
  );
  const className = `min-h-28 rounded-xl border bg-white p-4 text-left shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${active ? "border-blue-700 ring-1 ring-blue-700" : "border-slate-200 hover:border-slate-400"}`;
  return onClick ? (
    <button
      type="button"
      className={`w-full ${className}`}
      onClick={onClick}
      aria-pressed={pressed}
      aria-label={`${value} monitors ${label.toLowerCase()}`}
      title={title}
    >
      {contents}
    </button>
  ) : (
    <section className={className} aria-label={label} title={title}>
      {contents}
    </section>
  );
}

export function SummaryCards({
  summary,
  loading,
  filters,
  onStatus,
  onClearStatus,
}: {
  summary: MonitorSummary | null;
  loading: boolean;
  filters: MonitorFilters;
  onStatus: (status: MonitorFilters["status"]) => void;
  onClearStatus: () => void;
}) {
  if (loading && !summary)
    return (
      <div
        aria-label="Loading monitor summary"
        className="grid grid-cols-2 gap-3 xl:grid-cols-5"
      >
        {Array.from({ length: 6 }, (_, index) => (
          <div
            key={index}
            className="h-28 animate-pulse rounded-xl border border-slate-200 bg-white motion-reduce:animate-none"
          />
        ))}
      </div>
    );
  const pausedAndMaintenance = combinePausedMaintenance(
    summary?.paused,
    summary?.maintenance,
  );
  const cards = [
    {
      label: "Total monitors",
      icon: "◉",
      value: summary?.total ?? 0,
      status: "" as const,
    },
    {
      label: "Up",
      icon: "✓",
      value: statusCount(summary, "up"),
      status: "up" as const,
    },
    {
      label: "Down",
      icon: "!",
      value: statusCount(summary, "down"),
      status: "down" as const,
    },
    {
      label: "Degraded",
      icon: "~",
      value: statusCount(summary, "degraded"),
      status: "degraded" as const,
    },
    {
      label: "Paused or Maintenance",
      icon: "Ⅱ",
      value: pausedAndMaintenance,
      status: "paused" as const,
      title: `${summary?.paused ?? 0} paused and ${summary?.maintenance ?? 0} under maintenance`,
    },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
      {cards.map((card) => {
        const active = card.status
          ? filters.status === card.status
          : filters.status === "";
        return (
          <SummaryCard
            key={card.label}
            label={card.label}
            icon={card.icon}
            value={card.value}
            active={Boolean(card.status) && active}
            pressed={Boolean(card.status) && active}
            title={"title" in card ? card.title : undefined}
            onClick={() =>
              card.status
                ? active
                  ? onClearStatus()
                  : onStatus(card.status)
                : onClearStatus()
            }
          />
        );
      })}
      <SummaryCard
        label="Average uptime (30 days)"
        icon="↗"
        value={formatAverageUptime(summary?.avgUptimePct30d)}
      />
    </div>
  );
}

export function AttentionStrip({
  summary,
  incidents,
  ssl,
  onStatus,
}: {
  summary: MonitorSummary | null;
  incidents: IncidentSummary | null;
  ssl: SslSummary | null;
  onStatus: (status: MonitorFilters["status"]) => void;
}) {
  if (!summary || summary.total === 0) return null;
  const messages: Array<{ key: string; content: ReactNode }> = [];
  if (summary.down > 0)
    messages.push({
      key: "down",
      content: (
        <>
          <strong>
            {summary.down} monitor{summary.down === 1 ? " is" : "s are"} down
          </strong>
          <button
            type="button"
            className="min-h-11 font-semibold underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-800"
            onClick={() => onStatus("down")}
          >
            View
          </button>
        </>
      ),
    });
  if ((incidents?.open ?? 0) > 0)
    messages.push({
      key: "incidents",
      content: (
        <>
          <strong>
            {incidents?.open} open incident{incidents?.open === 1 ? "" : "s"}
          </strong>
          <Link
            className="inline-flex min-h-11 items-center font-semibold underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-800"
            to="/incidents"
          >
            View incidents
          </Link>
        </>
      ),
    });
  const sslAttention = (ssl?.counts.expiring ?? 0) + (ssl?.counts.expired ?? 0);
  if (sslAttention > 0)
    messages.push({
      key: "ssl",
      content: (
        <>
          <strong>
            {sslAttention} certificate{sslAttention === 1 ? " needs" : "s need"}{" "}
            attention
          </strong>
          <Link
            className="inline-flex min-h-11 items-center font-semibold underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-800"
            to="/ssl"
          >
            View certificates
          </Link>
        </>
      ),
    });
  if (messages.length === 0)
    return incidents && ssl ? (
      <p
        className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-950"
        role="status"
      >
        <span aria-hidden="true">✓ </span>All monitors are healthy
      </p>
    ) : null;
  return (
    <section
      aria-label="Items needing attention"
      className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-950"
    >
      {messages.map((message) => (
        <div key={message.key} className="flex flex-wrap items-center gap-2">
          <span aria-hidden="true">⚠</span>
          {message.content}
        </div>
      ))}
    </section>
  );
}

export function FilterBar({
  filters,
  updateFilters,
  onClear,
}: {
  filters: MonitorFilters;
  updateFilters: (update: (current: MonitorFilters) => MonitorFilters) => void;
  onClear: () => void;
}) {
  const [search, setSearch] = useState(filters.search);
  const [tag, setTag] = useState(filters.tag);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (search !== filters.search)
        updateFilters((current) => ({ ...current, search, page: 1 }));
    }, 400);
    return () => window.clearTimeout(timer);
  }, [filters.search, search, updateFilters]);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (tag !== filters.tag)
          updateFilters((current) => ({
            ...current,
            tag: tag.trim(),
            page: 1,
          }));
      }}
      className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(12rem,1fr)_12rem_10rem_11rem_10rem_auto_auto]"
    >
      <label className="space-y-1.5 text-sm font-medium text-slate-800">
        <span>Search by name</span>
        <input
          className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-100"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search monitors"
        />
      </label>
      <label className="space-y-1.5 text-sm font-medium text-slate-800">
        <span>Status</span>
        <select
          className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-100"
          value={filters.status}
          onChange={(event) =>
            updateFilters((current) => ({
              ...current,
              status: event.target.value as MonitorFilters["status"],
              page: 1,
            }))
          }
        >
          <option value="">All statuses</option>
          <option value="pending">Pending</option>
          <option value="up">Up</option>
          <option value="down">Down</option>
          <option value="degraded">Degraded</option>
          <option value="paused">Paused</option>
          <option value="maintenance">Maintenance</option>
        </select>
      </label>
      <label className="space-y-1.5 text-sm font-medium text-slate-800">
        <span>Tag</span>
        <input
          className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-100"
          value={tag}
          onChange={(event) => setTag(event.target.value)}
          placeholder="production"
        />
      </label>
      <div className="flex items-end">
        <Button
          type="submit"
          variant="soft"
          color="blue"
          className="!min-h-11 !cursor-pointer !px-4"
        >
          Apply tag
        </Button>
      </div>
      <label className="space-y-1.5 text-sm font-medium text-slate-800">
        <span>Sort by</span>
        <select
          className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-100"
          value={filters.sortBy}
          onChange={(event) =>
            updateFilters((current) => ({
              ...current,
              sortBy: event.target.value as MonitorFilters["sortBy"],
              page: 1,
            }))
          }
        >
          <option value="createdAt">Created date</option>
          <option value="name">Name</option>
          <option value="status">Status</option>
        </select>
      </label>
      <label className="space-y-1.5 text-sm font-medium text-slate-800">
        <span>Order</span>
        <select
          className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-100"
          value={filters.order}
          onChange={(event) =>
            updateFilters((current) => ({
              ...current,
              order: event.target.value as MonitorFilters["order"],
              page: 1,
            }))
          }
        >
          <option value="desc">Descending</option>
          <option value="asc">Ascending</option>
        </select>
      </label>
      <div className="flex items-end">
        <Button
          type="button"
          variant="soft"
          color="gray"
          onClick={onClear}
          className="!min-h-11 !cursor-pointer !px-4"
        >
          Clear filters
        </Button>
      </div>
    </form>
  );
}

export function LastUpdated({
  updatedAt,
  refreshing,
  onRefresh,
}: {
  updatedAt: Date | null;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs text-slate-600" aria-live="polite">
        Last updated{" "}
        {updatedAt ? formatOverviewRelativeTime(updatedAt.toISOString()) : "—"}
      </span>
      <button
        type="button"
        onClick={onRefresh}
        disabled={refreshing}
        className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:cursor-wait disabled:opacity-70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
      >
        {refreshing && (
          <span
            aria-hidden="true"
            className="h-4 w-4 animate-spin rounded-full border-2 border-blue-700 border-r-transparent motion-reduce:animate-none"
          />
        )}
        {refreshing ? "Refreshing…" : "Refresh"}
      </button>
    </div>
  );
}

export const Sparkline = memo(function Sparkline({
  points,
}: {
  points: SparklinePoint[];
}) {
  const geometry = useMemo(() => buildSparklineGeometry(points), [points]);
  const alternative = useMemo(() => sparklineTextAlternative(points), [points]);
  if (geometry.valueCount < 2)
    return <span className="text-xs text-slate-600">No data yet</span>;
  return (
    <svg
      className="block h-7 w-24 max-w-full"
      viewBox="0 0 96 28"
      role="img"
      aria-label={alternative}
    >
      {geometry.paths.map((path, index) => (
        <path
          key={`line-${index}`}
          d={path}
          fill="none"
          stroke="#2563EB"
          strokeWidth="1.8"
          vectorEffect="non-scaling-stroke"
        />
      ))}
      {geometry.successMarkers.map((point, index) => (
        <circle
          key={`ok-${index}`}
          cx={point.x}
          cy={point.y}
          r="1.5"
          fill="#2563EB"
        />
      ))}
      {geometry.failureMarkers.map((point, index) => (
        <rect
          key={`fail-${index}`}
          x={point.x - 2}
          y={point.y - 2}
          width="4"
          height="4"
          rx="0.5"
          fill="#B91C1C"
          stroke="white"
          strokeWidth="0.5"
        />
      ))}
    </svg>
  );
});

export function TrendCell({
  points,
  loading,
  error,
  status,
}: {
  points?: SparklinePoint[];
  loading: boolean;
  error: string;
  status: MonitorStatus;
}) {
  const label =
    status === "paused"
      ? "Paused"
      : status === "maintenance"
        ? "Maintenance"
        : "";
  if (error)
    return <span className="text-xs text-slate-600">Trend unavailable</span>;
  if (loading && !points)
    return (
      <span
        aria-label="Loading trend"
        className="inline-block h-7 w-24 animate-pulse rounded bg-slate-100 motion-reduce:animate-none"
      />
    );
  return (
    <div
      className={`flex min-w-0 items-center gap-2 ${label ? "opacity-60" : ""}`}
    >
      <Sparkline points={points ?? []} />
      {label && (
        <span className="text-xs font-semibold text-slate-700">{label}</span>
      )}
    </div>
  );
}

function MonitorName({ monitor }: { monitor: Monitor }) {
  const host = monitorHost(monitor.url);
  return (
    <div className="min-w-0">
      <Link
        to={`/dashboard/monitors/${encodeURIComponent(monitor._id)}`}
        className="inline-flex min-h-11 max-w-full items-center truncate font-semibold text-blue-800 underline decoration-blue-300 underline-offset-2 hover:text-blue-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
        title={monitor.name}
      >
        {monitor.name}
      </Link>
      {host && (
        <p className="max-w-56 truncate text-xs text-slate-600" title={host}>
          {host}
        </p>
      )}
    </div>
  );
}

export function MonitorRow({
  monitor,
  displayStatus,
  points,
  sparkLoading,
  sparkError,
  onEdit,
  onToggle,
  onDelete,
  working,
}: {
  monitor: Monitor;
  displayStatus: MonitorStatus;
  points?: SparklinePoint[];
  sparkLoading: boolean;
  sparkError: string;
  onEdit: () => void;
  onToggle: () => void;
  onDelete: () => void;
  working: boolean;
}) {
  const navigate = useNavigate();
  const open = () =>
    navigate(`/dashboard/monitors/${encodeURIComponent(monitor._id)}`);
  const keyOpen = (event: KeyboardEvent<HTMLElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      open();
    }
  };
  const actions = (
    <div
      className="flex flex-wrap gap-1.5"
      onClick={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        className="min-h-11 rounded-md px-2 text-xs font-semibold text-blue-800 underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
        onClick={onEdit}
        disabled={working}
      >
        Edit
      </button>
      <button
        type="button"
        className="min-h-11 rounded-md px-2 text-xs font-semibold text-slate-800 underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
        onClick={onToggle}
        disabled={working}
      >
        {monitor.isPaused ? "Resume" : "Pause"}
      </button>
      <button
        type="button"
        className="min-h-11 rounded-md px-2 text-xs font-semibold text-red-900 underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-800"
        onClick={onDelete}
        disabled={working}
      >
        Delete
      </button>
    </div>
  );
  return (
    <tr
      tabIndex={0}
      onClick={open}
      onKeyDown={keyOpen}
      className="cursor-pointer border-b border-slate-100 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-blue-700"
    >
      <td className="max-w-64 px-3 py-1">
        <MonitorName monitor={monitor} />
      </td>
      <td className="px-3 py-3">
        <StatusBadge status={displayStatus} />
      </td>
      <td className="px-3 py-3">
        <TrendCell
          points={points}
          loading={sparkLoading}
          error={sparkError}
          status={displayStatus}
        />
      </td>
      <td className="px-3 py-3 text-sm text-slate-800">
        {monitor.lastResponseMs === undefined
          ? "—"
          : `${Math.round(monitor.lastResponseMs)} ms`}
      </td>
      <td
        className="px-3 py-3 text-sm text-slate-700"
        title={formatAbsoluteTime(monitor.lastCheckedAt)}
      >
        {formatOverviewRelativeTime(monitor.lastCheckedAt)}
      </td>
      <td className="px-3 py-3 text-sm text-slate-700">
        {formatMonitorInterval(monitor.intervalSec)}
      </td>
      <td className="max-w-40 px-3 py-3">
        {monitor.tags.length === 0 ? (
          <span className="text-sm text-slate-500">—</span>
        ) : (
          <span
            className="block truncate text-xs text-slate-700"
            title={monitor.tags.join(", ")}
          >
            {monitor.tags.slice(0, 2).join(", ")}
            {monitor.tags.length > 2 ? ` +${monitor.tags.length - 2}` : ""}
          </span>
        )}
      </td>
      <td className="px-2 py-1">{actions}</td>
    </tr>
  );
}

function MonitorMobileCard({
  monitor,
  displayStatus,
  points,
  sparkLoading,
  sparkError,
  onEdit,
  onToggle,
  onDelete,
  working,
}: {
  monitor: Monitor;
  displayStatus: MonitorStatus;
  points?: SparklinePoint[];
  sparkLoading: boolean;
  sparkError: string;
  onEdit: () => void;
  onToggle: () => void;
  onDelete: () => void;
  working: boolean;
}) {
  const navigate = useNavigate();
  const open = () =>
    navigate(`/dashboard/monitors/${encodeURIComponent(monitor._id)}`);
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (
      event.target === event.currentTarget &&
      (event.key === "Enter" || event.key === " ")
    ) {
      event.preventDefault();
      open();
    }
  };
  return (
    <article
      tabIndex={0}
      onClick={open}
      onKeyDown={onKeyDown}
      className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <MonitorName monitor={monitor} />
        <StatusBadge status={displayStatus} />
      </div>
      <div className="mt-2">
        <TrendCell
          points={points}
          loading={sparkLoading}
          error={sparkError}
          status={displayStatus}
        />
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-700">
        <span>
          {monitor.lastResponseMs === undefined
            ? "Last response —"
            : `Last response ${Math.round(monitor.lastResponseMs)} ms`}
        </span>
        <span title={formatAbsoluteTime(monitor.lastCheckedAt)}>
          Last checked {formatOverviewRelativeTime(monitor.lastCheckedAt)}
        </span>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {monitor.tags.slice(0, 2).map((tag) => (
          <span
            key={tag}
            className="max-w-32 truncate rounded-full bg-slate-100 px-2 py-1 text-xs text-slate-700"
            title={tag}
          >
            {tag}
          </span>
        ))}
        {monitor.tags.length > 2 && (
          <span className="text-xs text-slate-700">
            +{monitor.tags.length - 2}
          </span>
        )}
      </div>
      <div
        className="mt-2 flex flex-wrap gap-1.5"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          className="min-h-11 px-2 text-xs font-semibold text-blue-800 underline"
          onClick={onEdit}
          disabled={working}
        >
          Edit
        </button>
        <button
          type="button"
          className="min-h-11 px-2 text-xs font-semibold text-slate-800 underline"
          onClick={onToggle}
          disabled={working}
        >
          {monitor.isPaused ? "Resume" : "Pause"}
        </button>
        <button
          type="button"
          className="min-h-11 px-2 text-xs font-semibold text-red-900 underline"
          onClick={onDelete}
          disabled={working}
        >
          Delete
        </button>
      </div>
    </article>
  );
}

export function MonitorsTable({
  items,
  total,
  filters,
  loading,
  error,
  onRetry,
  sparklines,
  sparkLoading,
  sparkError,
  onSparkRetry,
  onClearFilters,
  onCreate,
  onPageChange,
  onEdit,
  onToggle,
  onDelete,
  workingMonitorId,
  disabledActions,
  displayedStatus,
}: {
  items: Monitor[];
  total: number;
  filters: MonitorFilters;
  loading: boolean;
  error: string;
  onRetry: () => void;
  sparklines: SparklineMap | null;
  sparkLoading: boolean;
  sparkError: string;
  onSparkRetry: () => void;
  onClearFilters: () => void;
  onCreate: () => void;
  onPageChange: (page: number) => void;
  onEdit: (monitor: Monitor) => void;
  onToggle: (monitor: Monitor) => void;
  onDelete: (monitor: Monitor) => void;
  workingMonitorId: string;
  disabledActions?: boolean;
  displayedStatus: (monitor: Monitor) => MonitorStatus;
}) {
  const totalPages = Math.ceil(total / filters.limit);
  const hasFilters = Boolean(filters.search || filters.tag || filters.status);
  if (loading && items.length === 0)
    return (
      <div aria-label="Loading monitors" className="space-y-2">
        {Array.from({ length: 5 }, (_, index) => (
          <div
            key={index}
            className="h-16 animate-pulse rounded-lg bg-slate-100 motion-reduce:animate-none"
          />
        ))}
      </div>
    );
  if (error && items.length === 0)
    return (
      <div
        role="alert"
        className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
      >
        <p>{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-2 min-h-11 font-semibold underline"
        >
          Retry monitors
        </button>
      </div>
    );
  if (items.length === 0)
    return hasFilters ? (
      <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-6 py-12 text-center">
        <h2 className="font-semibold text-slate-950">
          No monitors match your filters
        </h2>
        <button
          type="button"
          onClick={onClearFilters}
          className="mt-3 min-h-11 font-semibold text-blue-800 underline"
        >
          Clear filters
        </button>
      </div>
    ) : (
      <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 px-6 py-12 text-center">
        <h2 className="font-semibold text-slate-950">
          Add your first monitor to start tracking uptime
        </h2>
        <button
          type="button"
          onClick={onCreate}
          className="mt-4 min-h-11 rounded-lg bg-blue-700 px-5 font-semibold text-white hover:bg-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
        >
          New monitor
        </button>
      </div>
    );
  return (
    <>
      {error && (
        <p
          role="alert"
          className="mb-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900"
        >
          Could not refresh monitors. Existing results are still shown.{" "}
          <button
            type="button"
            onClick={onRetry}
            className="min-h-11 font-semibold underline"
          >
            Retry
          </button>
        </p>
      )}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-600">
          {total} {total === 1 ? "monitor" : "monitors"} match your filters
        </p>
        {sparkError && (
          <p role="alert" className="text-xs text-amber-950">
            Trend unavailable.{" "}
            <button
              type="button"
              className="min-h-11 font-semibold underline"
              onClick={onSparkRetry}
            >
              Retry trends
            </button>
          </p>
        )}
      </div>
      <div className="space-y-3 md:hidden">
        {items.map((monitor) => (
          <MonitorMobileCard
            key={monitor._id}
            monitor={monitor}
            displayStatus={displayedStatus(monitor)}
            points={sparklines?.[monitor._id]}
            sparkLoading={sparkLoading}
            sparkError={sparkError}
            onEdit={() => onEdit(monitor)}
            onToggle={() => onToggle(monitor)}
            onDelete={() => onDelete(monitor)}
            working={disabledActions || workingMonitorId === monitor._id}
          />
        ))}
      </div>
      <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white md:block">
        <table className="w-full min-w-[850px] table-fixed text-left">
          <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
            <tr>
              <th scope="col" className="w-[19%] px-3 py-3">
                Name
              </th>
              <th scope="col" className="w-[13%] px-3 py-3">
                Status
              </th>
              <th scope="col" className="w-[12%] px-3 py-3">
                Trend<span className="sr-only">, last 24 hours</span>
              </th>
              <th scope="col" className="w-[11%] px-3 py-3">
                Last response
              </th>
              <th scope="col" className="w-[13%] px-3 py-3">
                Last checked
              </th>
              <th scope="col" className="w-[8%] px-3 py-3">
                Interval
              </th>
              <th scope="col" className="w-[10%] px-3 py-3">
                Tags
              </th>
              <th scope="col" className="w-[14%] px-2 py-3">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((monitor) => (
              <MonitorRow
                key={monitor._id}
                monitor={monitor}
                displayStatus={displayedStatus(monitor)}
                points={sparklines?.[monitor._id]}
                sparkLoading={sparkLoading}
                sparkError={sparkError}
                onEdit={() => onEdit(monitor)}
                onToggle={() => onToggle(monitor)}
                onDelete={() => onDelete(monitor)}
                working={disabledActions || workingMonitorId === monitor._id}
              />
            ))}
          </tbody>
        </table>
      </div>
      {totalPages > 1 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate-600">
            Page {filters.page} of {totalPages}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={filters.page <= 1}
              onClick={() => onPageChange(filters.page - 1)}
              className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold disabled:opacity-50"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={filters.page >= totalPages}
              onClick={() => onPageChange(filters.page + 1)}
              className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </>
  );
}
