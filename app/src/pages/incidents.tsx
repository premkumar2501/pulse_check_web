import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { IncidentSummaryCards, IncidentTable } from "../components/incidents";
import { WorkspaceNavigation } from "../components/workspace-navigation";
import { useIncidents, useIncidentSummary } from "../hooks/useIncidents";
import { monitorApi, type Monitor } from "../lib/monitorApi";
import type { IncidentFilters, IncidentStatus } from "../lib/incidentApi";
import { formatRelativeTime } from "../lib/incidentAlertHelpers";

const statuses: Array<{ value: "" | IncidentStatus; label: string }> = [
  { value: "", label: "All" },
  { value: "open", label: "Open" },
  { value: "acknowledged", label: "Acknowledged" },
  { value: "resolved", label: "Resolved" },
];

function isIncidentStatus(value: string | null): value is IncidentStatus {
  return value === "open" || value === "acknowledged" || value === "resolved";
}

function pageNumber(value: string | null): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 1;
}

export function IncidentsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const summary = useIncidentSummary(30_000);
  const statusValue = searchParams.get("status");
  const status = isIncidentStatus(statusValue) ? statusValue : undefined;
  const monitorId = searchParams.get("monitorId") || undefined;
  const from = searchParams.get("from") || undefined;
  const to = searchParams.get("to") || undefined;
  const page = pageNumber(searchParams.get("page"));
  const filters: IncidentFilters = useMemo(
    () => ({
      page,
      limit: 10,
      ...(status ? { status } : {}),
      ...(monitorId ? { monitorId } : {}),
      ...(from ? { from } : {}),
      ...(to ? { to } : {}),
    }),
    [from, monitorId, page, status, to],
  );
  const incidents = useIncidents(filters);
  const [monitors, setMonitors] = useState<Monitor[]>([]);
  const [monitorError, setMonitorError] = useState("");
  const [monitorLoading, setMonitorLoading] = useState(true);
  const [monitorSearch, setMonitorSearch] = useState("");
  const data = incidents.data;
  const totalPages = data?.meta.totalPages ?? 0;
  const filtered = Boolean(status || monitorId || from || to || page > 1);
  const selectedMonitor = monitors.find((monitor) => monitor._id === monitorId);
  const filteredMonitors = useMemo(
    () =>
      monitors.filter((monitor) =>
        monitor.name.toLowerCase().includes(monitorSearch.trim().toLowerCase()),
      ),
    [monitors, monitorSearch],
  );

  useEffect(() => {
    let active = true;
    const loadMonitors = async () => {
      try {
        const firstPage = await monitorApi.list({
          page: 1,
          limit: 50,
          search: "",
          status: "",
          tag: "",
          sortBy: "name",
          order: "asc",
        });
        const allMonitors = [...firstPage.items];
        for (let currentPage = 2; currentPage <= firstPage.meta.totalPages; currentPage += 1) {
          const nextPage = await monitorApi.list({
            page: currentPage,
            limit: 50,
            search: "",
            status: "",
            tag: "",
            sortBy: "name",
            order: "asc",
          });
          allMonitors.push(...nextPage.items);
        }
        if (active) {
          setMonitors(allMonitors);
          setMonitorError("");
        }
      } catch (error: unknown) {
        if (active) {
          setMonitorError(
            error instanceof Error ? error.message : "Could not load monitors.",
          );
        }
      } finally {
        if (active) setMonitorLoading(false);
      }
    };
    void loadMonitors();
    return () => {
      active = false;
    };
  }, []);

  const updateQuery = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== "page") next.delete("page");
    setSearchParams(next);
  };

  const clearFilters = () => setSearchParams(new URLSearchParams());
  const pageItems = data?.items ?? [];

  return (
    <main className="min-h-screen overflow-x-hidden bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-8">
          <Link to="/dashboard" className="flex min-h-11 items-center gap-2 text-lg font-bold tracking-tight text-slate-900">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-700 text-sm text-white">P</span>
            Pulse<span className="-ml-2 text-violet-700">Check</span>
          </Link>
          <WorkspaceNavigation />
        </div>
      </header>

      <section className="mx-auto max-w-7xl px-4 py-7 sm:px-8 sm:py-10">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <p className="text-sm font-semibold text-blue-800">MONITORING</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-950">Incidents</h1>
            <p className="mt-2 text-sm text-slate-600">Review failures, acknowledge active incidents, and keep a timeline of updates.</p>
          </div>
          <div className="flex items-center gap-3">
            <p className="text-xs text-slate-500" aria-live="polite">
              {incidents.updatedAt ? `Updated ${formatRelativeTime(incidents.updatedAt)}` : "Waiting for data"}
            </p>
            <button
              type="button"
              onClick={() => {
                incidents.refresh();
                summary.refresh();
              }}
              className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              Refresh
            </button>
          </div>
        </div>

        <div className="mt-6">
          {summary.error && (
            <div role="alert" className="mb-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
              <span>Summary unavailable: {summary.error}</span>
              <button type="button" onClick={summary.refresh} className="ml-3 min-h-11 font-semibold underline">Retry summary</button>
            </div>
          )}
          <IncidentSummaryCards summary={summary.data} loading={summary.loading} />
        </div>

        <section className="mt-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div role="tablist" aria-label="Filter incidents by status" className="flex flex-wrap gap-2">
            {statuses.map((item) => (
              <button
                key={item.label}
                type="button"
                role="tab"
                aria-selected={(status ?? "") === item.value}
                onClick={() => updateQuery("status", item.value)}
                className={`min-h-11 rounded-lg px-4 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
                  (status ?? "") === item.value
                    ? "bg-blue-700 text-white"
                    : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(12rem,1fr)_minmax(10rem,1fr)_minmax(10rem,1fr)_auto]">
            <label className="space-y-1.5">
              <span className="text-xs font-medium text-slate-700">Search monitors</span>
              <input
                className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                value={monitorSearch}
                onChange={(event) => setMonitorSearch(event.target.value)}
                placeholder="Type a monitor name"
              />
              <select
                aria-label="Filter by monitor"
                className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                value={monitorId ?? ""}
                onChange={(event) => updateQuery("monitorId", event.target.value)}
                disabled={monitorLoading}
              >
                <option value="">All monitors</option>
                {selectedMonitor && !filteredMonitors.some((monitor) => monitor._id === selectedMonitor._id) && (
                  <option value={selectedMonitor._id}>{selectedMonitor.name}</option>
                )}
                {filteredMonitors.map((monitor) => (
                  <option key={monitor._id} value={monitor._id}>{monitor.name}</option>
                ))}
              </select>
              {monitorError && <span className="block text-xs text-red-800">{monitorError}</span>}
            </label>
            <label className="space-y-1.5">
              <span className="text-xs font-medium text-slate-700">From</span>
              <input
                className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                type="date"
                value={from ?? ""}
                onChange={(event) => updateQuery("from", event.target.value)}
              />
            </label>
            <label className="space-y-1.5">
              <span className="text-xs font-medium text-slate-700">To</span>
              <input
                className="min-h-11 w-full rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                type="date"
                value={to ?? ""}
                onChange={(event) => updateQuery("to", event.target.value)}
              />
            </label>
            {filtered && (
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={clearFilters}
                  className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                >
                  Clear filters
                </button>
              </div>
            )}
          </div>
        </section>

        {incidents.error && (
          <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900">
            <p>{incidents.error}</p>
            <button type="button" onClick={incidents.refresh} className="mt-2 min-h-11 font-semibold underline">Retry incidents</button>
          </div>
        )}

        <div className="mt-5">
          <IncidentTable
            items={pageItems}
            loading={incidents.loading}
            filtered={filtered}
            error={incidents.error}
          />
        </div>
        {!incidents.loading && totalPages > 0 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-600">
              Page {data?.meta.page ?? page} of {totalPages} · {data?.meta.total ?? 0} incidents
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => updateQuery("page", String(page - 1))}
                className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => updateQuery("page", String(page + 1))}
                className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
