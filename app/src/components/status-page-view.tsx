import { useMemo, useRef, useState, type KeyboardEvent } from "react";
import {
  buildUptimeTextAlternative,
  formatDuration,
  formatIncidentDay,
  formatLocalDay,
  formatRelativeTime,
  getAccessibleBrandColor,
  getBannerConfig,
  getDaySegmentStyle,
} from "../lib/statusPageHelpers";
import type {
  ComponentStatus,
  OverallStatus,
  PublicStatusPayload,
} from "../lib/statusPagesApi";

const componentStatusLabels: Record<
  ComponentStatus,
  { label: string; icon: string; className: string }
> = {
  operational: {
    label: "Operational",
    icon: "✓",
    className: "status-label-operational",
  },
  degraded: {
    label: "Degraded",
    icon: "!",
    className: "status-label-warning",
  },
  down: { label: "Down", icon: "×", className: "status-label-danger" },
  paused: { label: "Paused", icon: "Ⅱ", className: "status-label-neutral" },
  maintenance: {
    label: "Maintenance",
    icon: "◷",
    className: "status-label-neutral",
  },
  unknown: {
    label: "Unknown",
    icon: "?",
    className: "status-label-neutral",
  },
};

export function StatusBanner({ status }: { status: OverallStatus }) {
  const config = getBannerConfig(status);
  return (
    <section
      className={`status-banner ${config.className}`}
      role="status"
      aria-label={`Overall status: ${config.label}`}
    >
      <span className="status-banner-icon" aria-hidden="true">
        {config.icon}
      </span>
      <span>{config.label}</span>
    </section>
  );
}

export function UptimeBar({
  days,
  uptimePct,
  paused = false,
  componentName,
}: {
  days: PublicStatusPayload["components"][number]["days"];
  uptimePct: number | null;
  paused?: boolean;
  componentName: string;
}) {
  const [rovingIndex, setRovingIndex] = useState(0);
  const [tooltipIndex, setTooltipIndex] = useState<number | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const summary = buildUptimeTextAlternative(days, uptimePct);
  const uptimeLabel =
    uptimePct === null ? "No data" : `${uptimePct.toFixed(1)}% uptime`;

  const moveFocus = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    if (days.length === 0) return;
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % days.length;
    if (event.key === "ArrowLeft") {
      nextIndex = (index - 1 + days.length) % days.length;
    }
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = days.length - 1;
    if (nextIndex === null) return;

    event.preventDefault();
    setRovingIndex(nextIndex);
    barRef.current
      ?.querySelector<HTMLButtonElement>(`[data-day-index="${nextIndex}"]`)
      ?.focus();
  };

  return (
    <div className={paused ? "opacity-60" : ""}>
      <div
        ref={barRef}
        className="flex min-w-0 gap-[2px]"
        role="group"
        aria-label={`${componentName} uptime history. ${summary}. Use left and right arrow keys to inspect days.`}
      >
        {days.map((day, index) => {
          const style = getDaySegmentStyle(day.status);
          const detail =
            day.uptimePct === null
              ? "No data"
              : `${day.uptimePct.toFixed(2)}% uptime`;
          const tooltip = `${formatLocalDay(day.date)}: ${detail} (${style.label})`;
          return (
            <button
              key={day.date}
              type="button"
              data-day-index={index}
              tabIndex={index === rovingIndex ? 0 : -1}
              title={tooltip}
              aria-label={`${tooltip}. ${index + 1} of ${days.length}.`}
              onFocus={() => {
                setRovingIndex(index);
                setTooltipIndex(index);
              }}
              onBlur={() => setTooltipIndex(null)}
              onClick={() => {
                setRovingIndex(index);
                setTooltipIndex(index);
              }}
              onKeyDown={(event) => moveFocus(event, index)}
              className={`status-day ${style.className} ${paused ? "status-day-paused" : ""}`}
            />
          );
        })}
      </div>
      {tooltipIndex !== null && days[tooltipIndex] && (
        <p className="mt-2 text-xs font-medium text-slate-700" role="status">
          {formatLocalDay(days[tooltipIndex].date)}:{" "}
          {days[tooltipIndex].uptimePct === null
            ? "No data"
            : `${days[tooltipIndex].uptimePct.toFixed(2)}% uptime`}
        </p>
      )}
      <p className="sr-only">{summary}</p>
      <div className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-500">
        <span>{days.length} days ago</span>
        <span className="font-semibold text-slate-700">{paused ? "Paused" : uptimeLabel}</span>
        <span>Today</span>
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-slate-600" aria-label="Uptime legend">
        <LegendItem status="operational" label="Operational" />
        <LegendItem status="degraded" label="Degraded" />
        <LegendItem status="outage" label="Outage" />
        <LegendItem status="no_data" label="No data" />
      </div>
    </div>
  );
}

function LegendItem({
  status,
  label,
}: {
  status: "operational" | "degraded" | "outage" | "no_data";
  label: string;
}) {
  const style = getDaySegmentStyle(status);
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className={`status-legend-swatch ${style.className}`}
        aria-hidden="true"
      />
      {label}
    </span>
  );
}

export function ComponentRow({
  component,
}: {
  component: PublicStatusPayload["components"][number];
}) {
  const status = componentStatusLabels[component.status];
  const uptime =
    component.uptimePct === null ? "No data" : `${component.uptimePct.toFixed(1)}%`;
  return (
    <article className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h3
            className="break-words text-base font-semibold text-slate-950"
            title={component.name}
          >
            {component.name}
          </h3>
          <span className={`mt-2 inline-flex items-center gap-2 text-sm font-medium ${status.className}`}>
            <span
              className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-xs"
              aria-hidden="true"
            >
              {status.icon}
            </span>
            {status.label}
          </span>
        </div>
        <p
          className={`shrink-0 text-sm font-semibold ${component.status === "paused" ? "text-slate-500" : "text-slate-800"}`}
          aria-label={`Uptime ${component.status === "paused" ? "excluded while paused" : uptime}`}
        >
          {component.status === "paused" ? "Paused" : uptime}
        </p>
      </div>
      <div className="mt-4">
        <UptimeBar
          days={component.days}
          uptimePct={component.uptimePct}
          paused={component.status === "paused"}
          componentName={component.name}
        />
      </div>
    </article>
  );
}

type ActiveIncident = PublicStatusPayload["activeIncidents"][number];
type RecentIncident = PublicStatusPayload["recentIncidents"][number];

export function IncidentItem({
  incident,
}: {
  incident: ActiveIncident | RecentIncident;
}) {
  const active = "title" in incident;
  return (
    <article className="min-w-0 border-l-2 border-amber-500 py-1 pl-4">
      <p className="break-words font-semibold text-slate-900">
        {active
          ? incident.title
          : `${incident.componentName} incident resolved`}
      </p>
      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm text-slate-600">
        {active ? (
          <>
            <span>{incident.status === "investigating" ? "Investigating" : "Monitoring"}</span>
            <time
              dateTime={incident.startedAt}
              title={new Date(incident.startedAt).toLocaleString()}
            >
              Started {formatRelativeTime(incident.startedAt)}
            </time>
          </>
        ) : (
          <>
            <time
              dateTime={incident.startedAt}
              title={new Date(incident.startedAt).toLocaleString()}
            >
              Started {new Date(incident.startedAt).toLocaleTimeString()}
            </time>
            <time
              dateTime={incident.resolvedAt}
              title={new Date(incident.resolvedAt).toLocaleString()}
            >
              Resolved {new Date(incident.resolvedAt).toLocaleTimeString()}
            </time>
            <span>Resolved after {formatDuration(incident.durationSec)}</span>
          </>
        )}
      </div>
    </article>
  );
}

function IncidentGroups({ payload }: { payload: PublicStatusPayload }) {
  const recentByDay = useMemo(() => {
    const groups = new Map<string, RecentIncident[]>();
    for (const incident of payload.recentIncidents) {
      const key = formatIncidentDay(incident.resolvedAt);
      const incidents = groups.get(key) ?? [];
      incidents.push(incident);
      groups.set(key, incidents);
    }
    return [...groups.entries()];
  }, [payload.recentIncidents]);

  return (
    <section className="mt-8" aria-labelledby="past-incidents-heading">
      <h2 id="past-incidents-heading" className="text-lg font-semibold text-slate-950">
        Past incidents
      </h2>
      {recentByDay.length === 0 ? (
        <p className="mt-3 rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
          No incidents in the last 14 days.
        </p>
      ) : (
        <div className="mt-4 space-y-5 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          {recentByDay.map(([day, incidents]) => (
            <div key={day}>
              <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
                {day}
              </h3>
              <div className="space-y-4">
                {incidents.map((incident, index) => (
                  <IncidentItem
                    key={`${incident.startedAt}-${index}`}
                    incident={incident}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function groupedComponents(
  components: PublicStatusPayload["components"],
): Array<{ heading?: string; items: PublicStatusPayload["components"] }> {
  const ungrouped = components.filter((component) => !component.group?.trim());
  const byGroup = new Map<string, PublicStatusPayload["components"]>();
  for (const component of components) {
    const group = component.group?.trim();
    if (!group) continue;
    const items = byGroup.get(group) ?? [];
    items.push(component);
    byGroup.set(group, items);
  }
  return [
    ...(ungrouped.length ? [{ items: ungrouped }] : []),
    ...[...byGroup.entries()].map(([heading, items]) => ({ heading, items })),
  ];
}

export function StatusPageView({
  payload,
  isPreview = false,
}: {
  payload: PublicStatusPayload;
  isPreview?: boolean;
}) {
  const brandColor = getAccessibleBrandColor(payload.page.brandColor);
  const groups = groupedComponents(payload.components);

  return (
    <main className="min-h-screen min-w-0 overflow-x-hidden bg-white text-slate-950">
      <div className="mx-auto w-full max-w-[760px] px-4 pb-10 pt-8 sm:px-7 sm:pt-12">
        {isPreview && (
          <p className="mb-5 inline-flex rounded-full border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-900">
            Preview (sample data)
          </p>
        )}
        <header className="text-center">
          <h1
            className="break-words text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl"
            title={payload.page.title}
          >
            {payload.page.title}
          </h1>
          {payload.page.description && (
            <p className="mx-auto mt-3 max-w-2xl break-words text-base leading-7 text-slate-600">
              {payload.page.description}
            </p>
          )}
        </header>

        <div className="mt-7">
          <StatusBanner status={payload.overallStatus} />
        </div>

        {payload.activeIncidents.length > 0 && (
          <section className="mt-8" aria-labelledby="active-incidents-heading">
            <h2 id="active-incidents-heading" className="text-lg font-semibold text-slate-950">
              Active incidents
            </h2>
            <div className="mt-4 space-y-4 rounded-xl border border-amber-200 bg-amber-50/60 p-4 sm:p-5">
              {payload.activeIncidents.map((incident) => (
                <IncidentItem key={incident.id} incident={incident} />
              ))}
            </div>
          </section>
        )}

        {payload.scheduledMaintenance.length > 0 && (
          <section className="mt-8" aria-labelledby="scheduled-maintenance-heading">
            <h2
              id="scheduled-maintenance-heading"
              className="text-lg font-semibold text-slate-950"
            >
              Scheduled maintenance
            </h2>
            <div className="mt-4 space-y-3">
              {payload.scheduledMaintenance.map((window, index) => (
                <article
                  key={`${window.title}-${window.startsAt}-${index}`}
                  className="rounded-xl border border-violet-200 bg-violet-50/60 p-4 sm:p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 title={window.title} className="max-w-full truncate font-semibold text-slate-900">{window.title}</h3>
                    <span className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-violet-200 bg-white px-2.5 py-1 text-xs font-semibold text-violet-900">
                      <span aria-hidden="true">{window.status === "active" ? "Ⅱ" : "◷"}</span>
                      {window.status === "active" ? "Active" : "Upcoming"}
                    </span>
                  </div>
                  <p title={window.componentNames.join(", ")} className="mt-2 break-words text-sm text-slate-600">
                    {window.componentNames.join(", ")}
                  </p>
                  <p className="mt-2 text-sm text-slate-600">
                    <time dateTime={window.startsAt}>
                      {new Date(window.startsAt).toLocaleString()}
                    </time>
                    {" - "}
                    <time dateTime={window.endsAt}>
                      {new Date(window.endsAt).toLocaleString()}
                    </time>
                  </p>
                </article>
              ))}
            </div>
          </section>
        )}

        <section className="mt-8" aria-labelledby="components-heading">
          <h2 id="components-heading" className="text-lg font-semibold text-slate-950">
            Components
          </h2>
          {payload.components.length === 0 ? (
            <p className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-600">
              No components have been added to this page yet.
            </p>
          ) : (
            <div className="mt-4 space-y-5">
              {groups.map((group, index) => (
                <div key={group.heading ?? `ungrouped-${index}`}>
                  {group.heading && (
                    <h3 className="mb-3 text-sm font-semibold text-slate-700">
                      {group.heading}
                    </h3>
                  )}
                  <div className="space-y-3">
                    {group.items.map((component) => (
                      <ComponentRow key={component.id} component={component} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <IncidentGroups payload={payload} />

        <footer className="mt-10 flex flex-col gap-2 border-t border-slate-200 pt-5 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <a
            href="/"
            className="min-h-11 inline-flex items-center font-semibold hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            style={{ color: brandColor }}
          >
            Powered by PulseCheck
          </a>
          <time
            dateTime={payload.generatedAt}
            title={new Date(payload.generatedAt).toLocaleString()}
          >
            Last updated {new Date(payload.generatedAt).toLocaleString()}
          </time>
        </footer>
      </div>
    </main>
  );
}
