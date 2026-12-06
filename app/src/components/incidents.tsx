import {
  useEffect,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { Link, useNavigate } from "react-router-dom";
import type {
  Incident,
  IncidentStatus,
  IncidentTimelineEntry,
} from "../lib/incidentApi";
import {
  formatAbsoluteTime,
  formatIncidentDuration,
  formatRelativeTime,
  getCauseLabel,
  getIncidentStatusLabel,
} from "../lib/incidentAlertHelpers";

const statusClass: Record<IncidentStatus, string> = {
  open: "border-red-300 bg-red-50 text-red-900",
  acknowledged: "border-amber-300 bg-amber-50 text-amber-900",
  resolved: "border-emerald-300 bg-emerald-50 text-emerald-900",
};

const statusIcon: Record<IncidentStatus, string> = {
  open: "!",
  acknowledged: "✓",
  resolved: "✓",
};

export function IncidentStatusBadge({ status }: { status: IncidentStatus }) {
  return (
    <span
      className={`inline-flex min-h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold ${statusClass[status]}`}
    >
      <span aria-hidden="true">{statusIcon[status]}</span>
      {getIncidentStatusLabel(status)}
    </span>
  );
}

export function IncidentSummaryCards({
  summary,
  loading,
}: {
  summary: {
    open: number;
    acknowledged: number;
    resolvedLast30d: number;
    avgDurationSecLast30d: number;
  } | null;
  loading: boolean;
}) {
  const average = summary
    ? summary.resolvedLast30d > 0
      ? formatIncidentDuration(summary.avgDurationSecLast30d)
      : "—"
    : "—";
  const cards = [
    { label: "Open", value: summary?.open, href: "/incidents?status=open" },
    {
      label: "Acknowledged",
      value: summary?.acknowledged,
      href: "/incidents?status=acknowledged",
    },
    { label: "Resolved (30 days)", value: summary?.resolvedLast30d },
    { label: "Average resolution time", value: average },
  ];
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map((card) => {
        const content = (
          <>
            <p className="text-sm font-medium text-slate-600">{card.label}</p>
            {loading && card.value === undefined ? (
              <div className="mt-3 h-7 w-24 animate-pulse rounded bg-slate-200" />
            ) : (
              <p className="mt-2 text-2xl font-semibold text-slate-950">
                {card.value ?? "—"}
              </p>
            )}
          </>
        );
        return card.href ? (
          <Link
            key={card.label}
            to={card.href}
            className="min-h-28 rounded-xl border border-slate-200 bg-white p-5 shadow-sm hover:border-blue-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            {content}
          </Link>
        ) : (
          <div
            key={card.label}
            className="min-h-28 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            {content}
          </div>
        );
      })}
    </div>
  );
}

function monitorName(incident: Incident): string {
  return typeof incident.monitor === "object" && incident.monitor
    ? incident.monitor.name
    : "Monitor";
}

function getDuration(incident: Incident, now: number): string {
  if (incident.status !== "resolved") {
    if (now === 0) return "Ongoing";
    return formatIncidentDuration(
      Math.max(0, Math.floor((now - Date.parse(incident.startedAt)) / 1000)),
      true,
    );
  }
  const seconds =
    incident.durationSec ??
    (incident.resolvedAt
      ? Math.floor(
          (Date.parse(incident.resolvedAt) - Date.parse(incident.startedAt)) /
            1000,
        )
      : 0);
  return formatIncidentDuration(seconds);
}

export function IncidentTable({
  items,
  loading,
  filtered,
  error,
}: {
  items: Incident[];
  loading: boolean;
  filtered: boolean;
  error: string;
}) {
  const navigate = useNavigate();
  const [now, setNow] = useState(0);
  const hasOpen = items.some((incident) => incident.status !== "resolved");
  useEffect(() => {
    if (!hasOpen) return;
    const update = () => setNow(Date.now());
    const initial = window.setTimeout(update, 0);
    const timer = window.setInterval(update, 1000);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(timer);
    };
  }, [hasOpen]);

  if (loading && items.length === 0) {
    return (
      <div aria-label="Loading incidents" className="space-y-3">
        {Array.from({ length: 5 }, (_, index) => (
          <div
            key={index}
            className="h-20 animate-pulse rounded-xl border border-slate-200 bg-white"
          />
        ))}
      </div>
    );
  }
  if (error && items.length === 0) return null;
  if (items.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
        <p className="font-semibold text-slate-900">
          {filtered
            ? "No incidents match these filters."
            : "No incidents yet. Your monitors are healthy."}
        </p>
      </div>
    );
  }

  const open = (incident: Incident) =>
    navigate(`/incidents/${encodeURIComponent(incident._id)}`);
  const rowKeyDown = (
    event: KeyboardEvent<HTMLTableRowElement>,
    incident: Incident,
  ) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      open(incident);
    }
  };

  return (
    <>
      <div className="space-y-3 md:hidden">
        {items.map((incident) => (
          <Link
            key={incident._id}
            to={`/incidents/${encodeURIComponent(incident._id)}`}
            className="block rounded-xl border border-slate-200 bg-white p-4 shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <IncidentStatusBadge status={incident.status} />
              <time
                dateTime={incident.startedAt}
                title={formatAbsoluteTime(incident.startedAt)}
                className="text-xs text-slate-500"
              >
                {formatRelativeTime(incident.startedAt)}
              </time>
            </div>
            <p className="mt-3 truncate font-semibold text-slate-900" title={monitorName(incident)}>
              {monitorName(incident)}
            </p>
            <p className="mt-1 text-sm text-slate-600">{getCauseLabel(incident.cause)}</p>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
              <span>{getDuration(incident, now)}</span>
              <span>{incident.failedChecks} failed checks</span>
            </div>
          </Link>
        ))}
      </div>
      <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white md:block">
        <table className="w-full min-w-[760px] divide-y divide-slate-200 text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 font-semibold">Monitor</th>
              <th className="px-4 py-3 font-semibold">Cause</th>
              <th className="px-4 py-3 font-semibold">Started</th>
              <th className="px-4 py-3 font-semibold">Duration</th>
              <th className="px-4 py-3 font-semibold">Failed checks</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((incident) => (
              <tr
                key={incident._id}
                tabIndex={0}
                role="link"
                aria-label={`View ${getIncidentStatusLabel(incident.status)} incident for ${monitorName(incident)}`}
                onClick={() => open(incident)}
                onKeyDown={(event) => rowKeyDown(event, incident)}
                className="cursor-pointer hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-blue-700"
              >
                <td className="whitespace-nowrap px-4 py-3">
                  <IncidentStatusBadge status={incident.status} />
                </td>
                <td className="max-w-52 truncate px-4 py-3 font-medium text-slate-900" title={monitorName(incident)}>
                  {monitorName(incident)}
                </td>
                <td className="px-4 py-3 text-slate-700">{getCauseLabel(incident.cause)}</td>
                <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                  <time dateTime={incident.startedAt} title={formatAbsoluteTime(incident.startedAt)}>
                    {formatRelativeTime(incident.startedAt)}
                  </time>
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-slate-700">{getDuration(incident, now)}</td>
                <td className="px-4 py-3 text-slate-700">{incident.failedChecks}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function IncidentTimeline({
  entries,
  currentUserId,
  currentUserName,
}: {
  entries: IncidentTimelineEntry[];
  currentUserId?: string;
  currentUserName?: string;
}) {
  const sorted = [...entries].sort(
    (left, right) => Date.parse(right.at) - Date.parse(left.at),
  );
  const labels = {
    opened: "Opened",
    acknowledged: "Acknowledged",
    note: "Note",
    resolved: "Resolved",
  } as const;
  const icons = {
    opened: "!",
    acknowledged: "✓",
    note: "✎",
    resolved: "✓",
  } as const;
  return (
    <ol className="relative space-y-5 border-l border-slate-200 pl-5">
      {sorted.map((entry, index) => (
        <li key={`${entry.at}-${entry.type}-${index}`} className="relative">
          <span className="absolute -left-[1.65rem] top-0.5 flex h-6 w-6 items-center justify-center rounded-full border border-slate-300 bg-white text-xs font-bold text-slate-700" aria-hidden="true">
            {icons[entry.type]}
          </span>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-slate-900">{labels[entry.type]}</p>
            <time dateTime={entry.at} title={formatAbsoluteTime(entry.at)} className="text-xs text-slate-500">
              {formatRelativeTime(entry.at)}
            </time>
          </div>
          <p className="mt-1 break-words text-sm text-slate-700">{entry.message}</p>
          {entry.by && (
            <p className="mt-1 text-xs text-slate-500">
              By {entry.by === currentUserId && currentUserName ? currentUserName : "an account user"}
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}

export function AddNoteForm({
  disabled,
  pending,
  onSubmit,
}: {
  disabled: boolean;
  pending: boolean;
  onSubmit: (message: string) => Promise<void>;
}) {
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = message.trim();
    if (trimmed.length < 1 || trimmed.length > 500) {
      setError("Enter a note between 1 and 500 characters.");
      return;
    }
    setError("");
    try {
      await onSubmit(trimmed);
      setMessage("");
    } catch (submitError: unknown) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Could not add this note.",
      );
    }
  };
  return (
    <form onSubmit={(event) => void handleSubmit(event)} className="space-y-3">
      {disabled && (
        <p className="text-sm text-slate-600">Notes are disabled for resolved incidents.</p>
      )}
      <label className="block space-y-1.5">
        <span className="text-sm font-medium text-slate-800">Add a note</span>
        <textarea
          value={message}
          onChange={(event) => setMessage(event.target.value.slice(0, 500))}
          onBlur={() => {
            if (message.trim().length > 500) {
              setError("Notes must be 500 characters or fewer.");
            }
          }}
          disabled={disabled || pending}
          maxLength={500}
          rows={4}
          className="min-h-28 w-full rounded-lg border border-slate-300 p-3 text-sm text-slate-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100"
        />
      </label>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs text-slate-500" aria-live="polite">
          {message.length}/500 characters
        </span>
        <button
          type="submit"
          disabled={disabled || pending || !message.trim()}
          className="min-h-11 rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
        >
          {pending ? "Adding…" : "Add note"}
        </button>
      </div>
      {error && <p role="alert" className="text-sm font-medium text-red-800">{error}</p>}
    </form>
  );
}

export function OpenIncidentBadge({
  incident,
  monitorName: name,
  acknowledging,
  onAcknowledge,
}: {
  incident: Incident;
  monitorName: string;
  acknowledging: boolean;
  onAcknowledge: () => void;
}) {
  return (
    <section className="flex flex-col justify-between gap-3 rounded-xl border border-red-300 bg-red-50 p-4 sm:flex-row sm:items-center">
      <div className="min-w-0">
        <p className="font-semibold text-red-950">
          Incident in progress since{" "}
          <time dateTime={incident.startedAt} title={formatAbsoluteTime(incident.startedAt)}>
            {formatRelativeTime(incident.startedAt)}
          </time>
        </p>
        <p className="mt-1 truncate text-sm text-red-900" title={name}>
          {name} · {getCauseLabel(incident.cause)}
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        <Link
          to={`/incidents/${encodeURIComponent(incident._id)}`}
          className="inline-flex min-h-11 items-center rounded-lg border border-red-300 bg-white px-4 text-sm font-semibold text-red-900 hover:bg-red-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700"
        >
          View incident
        </Link>
        {incident.status === "open" && (
          <button
            type="button"
            onClick={onAcknowledge}
            disabled={acknowledging}
            className="min-h-11 rounded-lg bg-red-800 px-4 text-sm font-semibold text-white hover:bg-red-900 disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-800"
          >
            {acknowledging ? "Acknowledging…" : "Acknowledge"}
          </button>
        )}
      </div>
    </section>
  );
}
