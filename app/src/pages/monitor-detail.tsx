import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Dialog } from "@radix-ui/themes";
import { useMonitorChecks } from "../hooks/useMonitorChecks";
import { useMonitorStats } from "../hooks/useMonitorStats";
import { ApiError } from "../lib/apiClient";
import type { StatsRange } from "../lib/checkResultsApi";
import { formatAbsoluteTime, formatRelativeTime } from "../lib/monitorFormatters";
import { monitorApi, type Monitor } from "../lib/monitorApi";
import {
  CheckResultsTable,
  RangeTabs,
  ResponseTimeChart,
  SectionError,
  StatCard,
  StatusBadge,
  UptimeBar,
} from "../components/monitor-results";
import {
  IncidentStatusBadge,
  OpenIncidentBadge,
} from "../components/incidents";
import {
  ChannelPicker,
  NoChannelsBanner,
} from "../components/alert-channels";
import { WorkspaceNavigation } from "../components/workspace-navigation";
import {
  useAcknowledgeIncident,
  useIncident,
  useMonitorIncidents,
} from "../hooks/useIncidents";
import { useAlertChannels, useMonitorChannels } from "../hooks/useAlertChannels";
import type { Incident } from "../lib/incidentApi";
import { getCauseLabel } from "../lib/incidentAlertHelpers";
import { useMaintenanceWindows } from "../hooks/useMaintenanceWindows";
import { MaintenanceBanner, MaintenanceStatusBadge } from "../components/maintenance-windows";
import { SslBanner, SslCertificateCard } from "../components/ssl-monitoring";
import { useMonitorSsl, useSslCheckNow } from "../hooks/useSsl";

function getErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Unable to reach the server. Check your connection and try again.";
}

function formatInterval(seconds: number): string {
  if (seconds % 3600 === 0) return `Every ${seconds / 3600} hours`;
  if (seconds % 60 === 0) return `Every ${seconds / 60} minutes`;
  return `Every ${seconds} seconds`;
}

function formatMilliseconds(value: number | undefined): string {
  return value === undefined ? "—" : `${Math.round(value)} ms`;
}

function formatUptime(value: number | undefined): string {
  return value === undefined ? "—" : `${value?.toFixed(2)}%`;
}

function PageHeader() {
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-8">
        <Link
          to="/dashboard"
          className="flex min-h-11 items-center gap-2 rounded text-lg font-bold tracking-tight text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-700 text-sm text-white">P</span>
          Pulse<span className="-ml-2 text-violet-700">Check</span>
        </Link>
        <WorkspaceNavigation />
      </div>
    </header>
  );
}

export function MonitorDetailPage() {
  const { id = "" } = useParams();
  const [monitorResult, setMonitorResult] = useState<{
    id: string;
    monitor: Monitor;
  } | null>(null);
  const [monitorError, setMonitorError] = useState("");
  const [monitorNotFound, setMonitorNotFound] = useState(false);
  const [monitorLoading, setMonitorLoading] = useState(true);
  const [monitorRefreshVersion, setMonitorRefreshVersion] = useState(0);
  const [monitorUpdatedAt, setMonitorUpdatedAt] = useState<Date | null>(null);
  const loadedMonitorId = useRef("");
  const [range, setRange] = useState<StatsRange>("24h");
  const [checksPage, setChecksPage] = useState(1);
  const [failedOnly, setFailedOnly] = useState(false);
  const [resumeLoading, setResumeLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const [incidentNotice, setIncidentNotice] = useState("");
  const [channelsOpen, setChannelsOpen] = useState(false);
  const [channelError, setChannelError] = useState("");
  const [channelSelection, setChannelSelection] = useState<{
    monitorId: string;
    originalIds: string;
    ids: string[];
  }>({ monitorId: "", originalIds: "", ids: [] });
  const monitorIncidents = useMonitorIncidents(id);
  const incidentSummary = useAcknowledgeIncident();
  const channels = useAlertChannels(1, 50);
  const channelAssignment = useMonitorChannels();
  const stats = useMonitorStats(id, range);
  const checks = useMonitorChecks(id, checksPage, failedOnly);
  const activeMaintenance = useMaintenanceWindows({ page: 1, limit: 10, status: "active", monitorId: id });
  const upcomingMaintenance = useMaintenanceWindows({ page: 1, limit: 10, status: "upcoming", monitorId: id });
  const activeWindow = activeMaintenance.items[0];
  const nextUpcomingWindow = upcomingMaintenance.items.find((item) => {
    const start = new Date(item.startsAt).getTime();
    return start <= Date.now() + 7 * 24 * 60 * 60 * 1000;
  });
  useEffect(() => {
    if (!nextUpcomingWindow) return;
    const delay = Math.max(0, new Date(nextUpcomingWindow.startsAt).getTime() - Date.now() + 25);
    const timer = window.setTimeout(() => {
      if (document.visibilityState === "visible") activeMaintenance.refresh();
    }, delay);
    return () => window.clearTimeout(timer);
  }, [activeMaintenance.refresh, nextUpcomingWindow]);
  const monitor = monitorResult?.id === id ? monitorResult.monitor : null;
  const ssl = useMonitorSsl(id, monitor?.ssl?.enabled ?? false);
  const sslCheck = useSslCheckNow(id, ssl.refresh);
  const activeIncidentId = monitor?.activeIncident ?? "";
  const activeIncidentState = useIncident(activeIncidentId);
  const activeIncident =
    activeIncidentState.incident &&
    activeIncidentState.incident._id === activeIncidentId
      ? activeIncidentState.incident
      : null;
  const activeIncidentMonitor =
    activeIncident &&
    typeof activeIncident.monitor === "object" &&
    activeIncident.monitor !== null
      ? activeIncident.monitor.name
      : monitor?.name ?? "Monitor";
  const attachedChannelIds = monitor?.alertChannels ?? [];
  const attachedChannelIdsKey = attachedChannelIds.join(",");
  const selectedChannelIds =
    channelSelection.monitorId === monitor?._id &&
    channelSelection.originalIds === attachedChannelIdsKey
      ? channelSelection.ids
      : attachedChannelIds;
  const attachedChannels = (channels.data?.items ?? []).filter((channel) =>
    attachedChannelIds.includes(channel._id),
  );

  const retryMonitor = useCallback(
    () => setMonitorRefreshVersion((version) => version + 1),
    [],
  );

  useEffect(() => {
    document.addEventListener("pulse-monitors-changed", retryMonitor);
    return () => document.removeEventListener("pulse-monitors-changed", retryMonitor);
  }, [retryMonitor]);

  useEffect(() => {
    let active = true;
    let requestInFlight = false;
    const load = async () => {
      if (document.visibilityState === "hidden" || requestInFlight) return;
      requestInFlight = true;
      setMonitorError("");
      setMonitorNotFound(false);
      if (loadedMonitorId.current !== id) setMonitorLoading(true);
      try {
        const result = await monitorApi.get(id);
        if (active) {
          setMonitorResult({ id, monitor: result });
          loadedMonitorId.current = id;
          setMonitorUpdatedAt(new Date());
        }
      } catch (error: unknown) {
        if (active) {
          setMonitorError(getErrorMessage(error));
          setMonitorNotFound(error instanceof ApiError && error.status === 404);
        }
      } finally {
        requestInFlight = false;
        if (active) setMonitorLoading(false);
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 15_000);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [id, monitorRefreshVersion]);

  const resumeMonitor = async () => {
    if (!monitor) return;
    setResumeLoading(true);
    setNotice("");
    try {
      const resumed = await monitorApi.resume(monitor._id);
      setMonitorResult({ id, monitor: resumed });
      setNotice("Monitor resumed. The next check is being scheduled.");
      retryMonitor();
    } catch (error: unknown) {
      setNotice(getErrorMessage(error));
    } finally {
      setResumeLoading(false);
    }
  };

  const acknowledgeActiveIncident = async (incident: Incident) => {
    setIncidentNotice("");
    try {
      await incidentSummary.acknowledge(incident._id);
      setIncidentNotice("Incident acknowledged.");
      monitorIncidents.refresh();
      retryMonitor();
    } catch (error: unknown) {
      if (error instanceof ApiError && error.status === 409) {
        setIncidentNotice("Already acknowledged.");
        activeIncidentState.refresh();
      } else {
        setIncidentNotice(
          error instanceof Error ? error.message : "Could not acknowledge this incident.",
        );
      }
    }
  };

  const saveAlertChannels = async () => {
    if (!monitor) return;
    setChannelError("");
    try {
      await channelAssignment.save(monitor._id, selectedChannelIds);
      setChannelsOpen(false);
      setNotice("Alert channels updated.");
      retryMonitor();
    } catch (error: unknown) {
      setChannelError(
        error instanceof Error ? error.message : "Could not attach alert channels.",
      );
    }
  };

  const turnOnSsl = async () => {
    if (!monitor) return;
    try {
      const updated = await monitorApi.update(monitor._id, { sslCheck: true });
      setMonitorResult({ id, monitor: updated });
      ssl.retry();
      setNotice("SSL certificate monitoring is on.");
    } catch (error: unknown) {
      setNotice(getErrorMessage(error));
    }
  };

  const allUpdatedAt = [monitorUpdatedAt, stats.updatedAt, checks.updatedAt]
    .filter((date): date is Date => date !== null)
    .sort((left, right) => right.getTime() - left.getTime())[0];

  if (!monitor && monitorNotFound) {
    return (
      <main className="min-h-screen bg-slate-50">
        <PageHeader />
        <section className="mx-auto max-w-3xl px-4 py-16 sm:px-8">
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
            <h1 className="text-2xl font-semibold text-slate-950">Monitor not found</h1>
            <p className="mt-2 text-sm text-slate-600">
              This monitor may have been deleted, or you may not have access to it.
            </p>
            <Link
              to="/dashboard"
              className="mt-6 inline-flex min-h-11 items-center rounded-lg bg-blue-700 px-5 font-semibold text-white hover:bg-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              Return to monitors
            </Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen overflow-x-hidden bg-slate-50">
      <PageHeader />
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-8 sm:py-9">
        {monitor && (
          <div className="mb-5">
            <Link
              to="/dashboard"
              className="inline-flex min-h-11 items-center text-sm font-semibold text-blue-700 hover:text-blue-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              ← All monitors
            </Link>
          </div>
        )}

        {!monitor && monitorError ? (
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <h1 className="text-xl font-semibold text-slate-950">Unable to load monitor</h1>
            <SectionError message={monitorError} onRetry={retryMonitor} />
          </section>
        ) : (
          <>
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
              <div className="min-w-0 flex-1">
                {monitor ? (
                  <>
                    <div className="flex flex-wrap items-center gap-3">
                      <h1 className="max-w-full break-words text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
                        {monitor.name}
                      </h1>
                      {activeWindow ? <MaintenanceStatusBadge status="active" /> : <StatusBadge status={monitor.isPaused ? "paused" : monitor.status} />}
                    </div>
                    <p
                      className="mt-2 max-w-full truncate text-sm text-slate-600"
                      title={monitor.url}
                    >
                      {monitor.url}
                    </p>
                    <p className="mt-2 text-sm text-slate-600">
                      <span className="font-semibold text-slate-800">{monitor.method}</span>
                      <span aria-hidden="true"> · </span>
                      {formatInterval(monitor.intervalSec)}
                    </p>
                  </>
                ) : (
                  <div className="space-y-3" aria-label="Loading monitor">
                    <div className="h-8 w-64 animate-pulse rounded bg-slate-200" />
                    <div className="h-4 w-full max-w-xl animate-pulse rounded bg-slate-200" />
                  </div>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="mr-1 text-xs text-slate-500" aria-live="polite">
                  {allUpdatedAt
                    ? `Updated ${formatRelativeTime(allUpdatedAt)}`
                    : "Waiting for data"}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    retryMonitor();
                    stats.refresh();
                    checks.refresh();
                  }}
                  className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                >
                  Refresh
                </button>
              </div>
            </div>

            {monitorError && monitor && (
              <div className="mt-4">
                <SectionError message={monitorError} onRetry={retryMonitor} />
              </div>
            )}

            {activeWindow && <MaintenanceBanner window={activeWindow} onExpire={activeMaintenance.refresh} />}
            {!activeWindow && nextUpcomingWindow && (
              <p className="mt-4 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-950" role="status">
                Upcoming maintenance starts {new Date(nextUpcomingWindow.startsAt).toLocaleString()}. <Link className="font-semibold underline" to={`/maintenance/${encodeURIComponent(nextUpcomingWindow._id)}`}>View window</Link>
              </p>
            )}
            {(activeMaintenance.error || upcomingMaintenance.error) && (
              <p className="mt-3 rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-700" role="alert">
                Maintenance schedule could not be refreshed. <button type="button" className="font-semibold underline" onClick={() => { activeMaintenance.refresh(); upcomingMaintenance.refresh(); }}>Retry</button>
              </p>
            )}

            {monitor && <SslBanner info={ssl.data} />}

            {monitor?.isPaused && (
              <section className="mt-6 flex flex-col justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 sm:flex-row sm:items-center">
                <div>
                  <h2 className="font-semibold text-amber-950">This monitor is paused.</h2>
                  <p className="mt-1 text-sm text-amber-900">
                    Resume it to start checking.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void resumeMonitor()}
                  disabled={resumeLoading}
                  className="min-h-11 shrink-0 rounded-lg bg-amber-800 px-5 font-semibold text-white hover:bg-amber-900 disabled:cursor-wait disabled:opacity-70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-800"
                >
                  {resumeLoading ? "Resuming…" : "Resume monitor"}
                </button>
              </section>
            )}

            {notice && (
              <p className="mt-4 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-950" role="status">
                {notice}
              </p>
            )}

            {monitor?.activeIncident && activeIncident && (
              <div className="mt-5">
                <OpenIncidentBadge
                  incident={activeIncident}
                  monitorName={activeIncidentMonitor}
                  acknowledging={incidentSummary.pending}
                  onAcknowledge={() => void acknowledgeActiveIncident(activeIncident)}
                />
              </div>
            )}
            {monitor?.activeIncident && !activeIncident && (
              <section className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50 p-4">
                <p className="font-semibold text-red-950">
                  Incident in progress.{" "}
                  {activeIncidentState.error
                    ? "The incident details could not be loaded."
                    : "Loading incident details…"}
                </p>
                <Link to={`/incidents/${encodeURIComponent(monitor.activeIncident)}`} className="inline-flex min-h-11 items-center rounded-lg border border-red-300 bg-white px-4 text-sm font-semibold text-red-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700">
                  View incident
                </Link>
              </section>
            )}
            {incidentNotice && (
              <p role="status" className="mt-3 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-950">
                {incidentNotice}
              </p>
            )}

            {monitor && (
              <SslCertificateCard
                monitor={monitor}
                info={ssl.data}
                loading={ssl.loading}
                error={ssl.error}
                onRetry={ssl.retry}
                onCheck={() => void sslCheck.check(ssl.data?.enabled ? ssl.data.lastCheckedAt : null)}
                checking={sslCheck.checking}
                cooldown={sslCheck.cooldown}
                checkError={sslCheck.error}
                checkMessage={sslCheck.message}
                onTurnOn={() => void turnOnSsl()}
                checksPaused={Boolean(activeWindow)}
              />
            )}

            {monitor && (
              <section className="mt-5 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-slate-950">Alert channels</h2>
                    {attachedChannels.length > 0 ? (
                      <div className="mt-2 flex flex-wrap gap-2">
                        {attachedChannels.map((channel) => (
                          <span key={channel._id} className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 text-xs font-medium text-slate-700" title={channel.name}>
                            <span aria-hidden="true">{channel.type === "email" ? "✉" : channel.type === "webhook" ? "↗" : "◉"}</span>
                            <span className="max-w-40 truncate">{channel.name}</span>
                            {!channel.isActive && <span className="text-amber-800">Inactive</span>}
                          </span>
                        ))}
                      </div>
                    ) : null}
                    {channels.error && (
                      <p role="alert" className="mt-2 text-sm text-red-800">
                        Could not load channel names. <button type="button" onClick={channels.refresh} className="min-h-11 font-semibold underline">Retry</button>
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <Link to="/settings/alerts" className="inline-flex min-h-11 items-center text-sm font-semibold text-blue-800 underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">
                      Manage
                    </Link>
                    {attachedChannelIds.length > 0 && (
                      <button type="button" onClick={() => setChannelsOpen(true)} className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">
                        Change
                      </button>
                    )}
                  </div>
                </div>
                {attachedChannelIds.length === 0 && (
                  <div className="mt-3">
                    <NoChannelsBanner onAttach={() => setChannelsOpen(true)} />
                  </div>
                )}
              </section>
            )}

            {monitor && (
              <section className="mt-5 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-slate-950">Recent incidents</h2>
                    <p className="mt-1 text-sm text-slate-500">The latest incidents for this monitor.</p>
                  </div>
                  <Link to={`/incidents?monitorId=${encodeURIComponent(monitor._id)}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-blue-800 underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">
                    View all
                  </Link>
                </div>
                {monitorIncidents.error && (
                  <div role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
                    <p>{monitorIncidents.error}</p>
                    <button type="button" onClick={monitorIncidents.refresh} className="mt-2 min-h-11 font-semibold underline">Retry incidents</button>
                  </div>
                )}
                {monitorIncidents.loading && !monitorIncidents.data ? (
                  <div aria-label="Loading recent incidents" className="mt-4 h-20 animate-pulse rounded-lg bg-slate-100" />
                ) : (monitorIncidents.data?.items.length ?? 0) === 0 ? (
                  <p className="mt-4 text-sm text-slate-600">No incidents for this monitor.</p>
                ) : (
                  <ul className="mt-3 divide-y divide-slate-100">
                    {monitorIncidents.data?.items.map((incident) => (
                      <li key={incident._id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                        <div className="flex min-w-0 flex-wrap items-center gap-2">
                          <IncidentStatusBadge status={incident.status} />
                          <span className="truncate text-sm font-medium text-slate-800">{getCauseLabel(incident.cause)}</span>
                          <time dateTime={incident.startedAt} title={formatAbsoluteTime(incident.startedAt)} className="text-xs text-slate-500">{formatRelativeTime(incident.startedAt)}</time>
                        </div>
                        <Link to={`/incidents/${encodeURIComponent(incident._id)}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-blue-800 underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">
                          View
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}

            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard
                label="Uptime"
                value={formatUptime(stats.data?.uptimePct)}
                loading={stats.loading && !stats.data}
              />
              <StatCard
                label="Average response"
                value={formatMilliseconds(stats.data?.avgMs)}
                loading={stats.loading && !stats.data}
              />
              <StatCard
                label="p95 response"
                value={formatMilliseconds(stats.data?.p95Ms)}
                loading={stats.loading && !stats.data}
              />
              <StatCard
                label="Last check"
                value={formatRelativeTime(monitor?.lastCheckedAt)}
                detail={
                  monitor?.lastCheckedAt
                    ? `Next check ${monitor.nextCheckAt ? formatRelativeTime(monitor.nextCheckAt) : "not scheduled"}`
                    : "Next check pending"
                }
                loading={monitorLoading && !monitor}
              />
            </div>

            {monitor?.status === "pending" &&
              stats.data?.totalChecks === 0 &&
              checks.meta.total === 0 &&
              !checks.error &&
              !checks.loading && (
                <div className="mt-6 rounded-xl border border-blue-200 bg-blue-50 p-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <StatusBadge status="pending" />
                    <p className="text-sm text-blue-950">
                      Waiting for the first check. This usually takes less than a minute.
                    </p>
                  </div>
                </div>
              )}

            <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold text-slate-950">Performance</h2>
              <RangeTabs value={range} onChange={setRange} />
            </div>

            <div className="mt-4 grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
              <ResponseTimeChart
                stats={stats.data}
                range={range}
                loading={stats.loading}
                error={stats.error}
                onRetry={stats.refresh}
              />
              <UptimeBar
                stats={stats.data}
                range={range}
                anchorTime={stats.updatedAt?.getTime() ?? 0}
                loading={stats.loading}
                error={stats.error}
                onRetry={stats.refresh}
              />
            </div>

            <div className="mt-7">
              <CheckResultsTable
                items={checks.items}
                meta={checks.meta}
                loading={checks.loading}
                error={checks.error}
                page={checksPage}
                failedOnly={failedOnly}
                onPageChange={setChecksPage}
                onFilterChange={(nextFailedOnly) => {
                  setFailedOnly(nextFailedOnly);
                  setChecksPage(1);
                }}
                onRetry={checks.refresh}
              />
            </div>

            {monitor?.lastCheckedAt && (
              <p className="sr-only">
                Last check at {formatAbsoluteTime(monitor.lastCheckedAt)}.
              </p>
            )}
          </>
        )}
      </div>

      <Dialog.Root open={channelsOpen} onOpenChange={setChannelsOpen}>
        <Dialog.Content className="!max-h-[90vh] !overflow-y-auto" maxWidth="620px">
          <Dialog.Title>Manage alert channels</Dialog.Title>
          <Dialog.Description size="2" mb="4" color="gray">
            Select which channels receive incident notifications for this monitor.
          </Dialog.Description>
          {channelError && <p role="alert" className="mb-3 text-sm text-red-800">{channelError}</p>}
          <ChannelPicker
            selected={selectedChannelIds}
            onChange={(ids) => {
              if (!monitor) return;
              setChannelSelection({
                monitorId: monitor._id,
                originalIds: attachedChannelIdsKey,
                ids,
              });
            }}
            disabled={channelAssignment.saving}
          />
          <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-4">
            <button type="button" onClick={() => setChannelsOpen(false)} className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700">Cancel</button>
            <button type="button" onClick={() => void saveAlertChannels()} disabled={channelAssignment.saving} className="min-h-11 rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60">
              {channelAssignment.saving ? "Saving…" : "Save channels"}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Root>
    </main>
  );
}
