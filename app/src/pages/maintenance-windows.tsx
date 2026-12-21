import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { AlertDialog } from "@radix-ui/themes";
import { MaintenanceTable } from "../components/maintenance-windows";
import { WorkspaceNavigation } from "../components/workspace-navigation";
import { useMaintenanceMutations, useMaintenanceWindows } from "../hooks/useMaintenanceWindows";
import { monitorApi, type Monitor } from "../lib/monitorApi";
import { ApiError } from "../lib/apiClient";
import type { MaintenanceWindowStatus } from "../lib/maintenanceWindowsApi";

const tabs: Array<{ label: string; value: MaintenanceWindowStatus | "" }> = [
  { label: "Active", value: "active" }, { label: "Upcoming", value: "upcoming" }, { label: "Completed", value: "completed" }, { label: "All", value: "" },
];

export function MaintenanceWindowsPage() {
  const [search, setSearch] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const rawStatus = search.get("status") ?? "";
  const status: MaintenanceWindowStatus | "" = tabs.some((tab) => tab.value === rawStatus) ? rawStatus as MaintenanceWindowStatus | "" : "";
  const monitorId = search.get("monitorId") ?? "";
  const pageNum = Math.max(1, Number(search.get("page") ?? "1") || 1);
  const filters = useMemo(() => ({ page: pageNum, limit: 10, ...(status ? { status } : {}), ...(monitorId ? { monitorId } : {}) }), [pageNum, status, monitorId]);
  const data = useMaintenanceWindows(filters);
  const mutations = useMaintenanceMutations();
  const [monitors, setMonitors] = useState<Monitor[]>([]);
  const [monitorSearch, setMonitorSearch] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [pendingWindow, setPendingWindow] = useState<{ id: string; force: boolean; title: string } | null>(null);
  const [limitCount, setLimitCount] = useState(0);
  useEffect(() => {
    const state = location.state as { notice?: unknown } | null;
    if (typeof state?.notice === "string") {
      setNotice(state.notice);
      navigate(location.pathname + location.search, { replace: true, state: null });
    }
  }, [location.pathname, location.search, location.state, navigate]);
  useEffect(() => {
    let alive = true;
    void monitorApi.list({ page: 1, limit: 50, search: "", status: "", tag: "", sortBy: "name", order: "asc" }).then(async (first) => {
      const rest = await Promise.all(Array.from({ length: Math.max(0, first.meta.totalPages - 1) }, (_, index) => monitorApi.list({ page: index + 2, limit: 50, search: "", status: "", tag: "", sortBy: "name", order: "asc" })));
      if (alive) setMonitors([...first.items, ...rest.flatMap((pageResult) => pageResult.items)]);
    }).catch(() => undefined);
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    let alive = true;
    void Promise.all(["active", "upcoming"].map((windowStatus) => import("../lib/maintenanceWindowsApi").then(({ maintenanceWindowsApi }) => maintenanceWindowsApi.list({ status: windowStatus as MaintenanceWindowStatus, limit: 50 })))).then((pages) => { if (alive) setLimitCount(pages.reduce((total, result) => total + result.meta.total, 0)); }).catch(() => undefined);
    return () => { alive = false; };
  }, [data.updatedAt]);
  const updateQuery = (next: { status?: string; monitorId?: string; page?: number }) => {
    const params = new URLSearchParams(search);
    for (const [key, value] of Object.entries(next)) value ? params.set(key, String(value)) : params.delete(key);
    if (next.status !== undefined || next.monitorId !== undefined) params.set("page", "1");
    setSearch(params, { replace: true });
  };
  const clearFilters = () => setSearch(new URLSearchParams());
  const canCreate = limitCount < 20;
  const filteredMonitors = monitors.filter((monitor) => monitor.name.toLocaleLowerCase().includes(monitorSearch.toLocaleLowerCase()));
  const confirmAction = async () => {
    if (!pendingWindow) return;
    setError(""); setNotice("");
    try {
      if (pendingWindow.force) await mutations.remove(pendingWindow.id, true);
      else if (pendingWindow.id.endsWith(":end")) await mutations.endNow(pendingWindow.id.slice(0, -4));
      else await mutations.remove(pendingWindow.id);
      setNotice(pendingWindow.id.endsWith(":end") ? "Maintenance ended. Checks will resume." : "Maintenance window deleted.");
      setPendingWindow(null); data.refresh();
    } catch (actionError: unknown) {
      if (actionError instanceof ApiError && actionError.status === 409 && pendingWindow.id.endsWith(":end")) {
        setNotice("This window already ended.");
        setPendingWindow(null);
        data.refresh();
      } else setError(actionError instanceof Error ? actionError.message : "The action could not be completed.");
    }
  };
  const noFilters = !status && !monitorId;
  const empty = !data.loading && data.items.length === 0;
  return <main className="min-h-screen min-w-0 overflow-x-hidden bg-slate-50">
    <header className="border-b border-slate-200 bg-white"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-8"><Link to="/dashboard" className="min-h-11 flex items-center gap-2 text-lg font-bold text-slate-900"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-700 text-sm text-white">P</span>Pulse<span className="-ml-2 text-violet-700">Check</span></Link><WorkspaceNavigation /></div></header>
    <section className="mx-auto max-w-7xl px-4 py-7 sm:px-8 sm:py-10">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="text-sm font-semibold text-blue-800">SCHEDULED OPERATIONS</p><h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-950">Maintenance windows</h1><p className="mt-2 text-slate-600">Plan downtime and control checks and alerts.</p></div><div className="flex flex-col items-start gap-1 sm:items-end"><button type="button" disabled={!canCreate} title={!canCreate ? "You have reached the 20 upcoming or active window limit." : undefined} onClick={() => navigate("/maintenance/new")} className="min-h-11 rounded-lg bg-blue-700 px-5 font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50">Schedule maintenance</button>{!canCreate && <span className="text-xs text-amber-900">20 upcoming or active windows. Complete or delete one to schedule another.</span>}</div></div>
      {notice && <p role="status" className="mt-4 rounded-lg border border-green-300 bg-green-50 p-3 text-sm text-green-950">{notice}</p>}{error && <p role="alert" className="mt-4 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-950">{error}</p>}
      <div className="mt-6 flex min-w-0 flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div className="flex max-w-full overflow-x-auto rounded-lg border border-slate-200 bg-white p-1" role="group" aria-label="Maintenance status filter">{tabs.map((tab) => <button key={tab.label} type="button" aria-pressed={status === tab.value} onClick={() => updateQuery({ status: tab.value })} className={`min-h-11 shrink-0 rounded-md px-3 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-700 ${status === tab.value ? "bg-blue-50 text-blue-900" : "text-slate-700 hover:bg-slate-50"}`}>{tab.label}</button>)}</div><div className="flex w-full max-w-sm flex-col gap-1"><label htmlFor="monitor-filter-search" className="text-sm font-semibold text-slate-800">Filter by monitor</label><input id="monitor-filter-search" value={monitorSearch} onChange={(event) => setMonitorSearch(event.target.value)} placeholder="Search monitor names" className="min-h-11 rounded-t-lg border border-slate-300 px-3 text-sm"/><select id="monitor-filter" value={monitorId} onChange={(event) => updateQuery({ monitorId: event.target.value })} className="min-h-11 rounded-b-lg border border-slate-300 bg-white px-3 text-sm" aria-label="Filter maintenance windows by monitor"><option value="">All monitors</option>{filteredMonitors.map((monitor) => <option key={monitor._id} value={monitor._id}>{monitor.name}</option>)}</select></div></div>
      {data.error && <div className="mt-5 rounded-xl border border-red-200 bg-white p-5" role="alert"><p className="font-semibold text-red-900">Could not load maintenance windows</p><p className="mt-1 text-sm text-slate-700">{data.error}</p><button type="button" onClick={data.refresh} className="mt-3 min-h-11 rounded-md px-3 font-semibold text-blue-800 underline">Retry</button></div>}
      {data.loading && data.items.length === 0 && <div className="mt-5 space-y-3" aria-label="Loading maintenance windows"><div className="h-14 animate-pulse motion-reduce:animate-none rounded-xl bg-slate-200"/><div className="h-40 animate-pulse motion-reduce:animate-none rounded-xl bg-slate-200"/></div>}
      {empty && !data.error && <section className="mt-5 rounded-xl border border-slate-200 bg-white p-7 text-center sm:p-10"><p className="text-3xl" aria-hidden="true">◷</p><h2 className="mt-2 text-xl font-semibold text-slate-950">{noFilters ? "No maintenance windows yet" : "No windows match these filters"}</h2><p className="mx-auto mt-2 max-w-lg text-slate-600">{noFilters ? "Schedule maintenance to silence alerts during planned downtime." : "Try another status or monitor, or clear the filters."}</p>{noFilters ? <button type="button" disabled={!canCreate} onClick={() => navigate("/maintenance/new")} className="mt-5 min-h-11 rounded-lg bg-blue-700 px-5 font-semibold text-white disabled:opacity-50">Schedule maintenance</button> : <button type="button" onClick={clearFilters} className="mt-5 min-h-11 rounded-lg border border-slate-300 px-5 font-semibold">Clear filters</button>}</section>}
      {data.items.length > 0 && <div className="mt-5"><MaintenanceTable windows={data.items} onExpire={data.refresh} onEnd={(item) => setPendingWindow({ id: `${item._id}:end`, force: false, title: item.title })} onDelete={(item) => setPendingWindow({ id: item._id, force: item.status === "active", title: item.title })}/>{data.loading && <p className="mt-2 text-xs text-slate-500" aria-live="polite">Refreshing…</p>}</div>}
      {!data.loading && data.meta.totalPages > 1 && <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4"><p className="text-sm text-slate-600">Page {data.meta.page} of {data.meta.totalPages} · {data.meta.total} windows</p><div className="flex gap-2"><button type="button" disabled={pageNum <= 1} onClick={() => updateQuery({ page: pageNum - 1 })} className="min-h-11 rounded-lg border border-slate-300 px-4 font-semibold disabled:opacity-50">Previous</button><button type="button" disabled={pageNum >= data.meta.totalPages} onClick={() => updateQuery({ page: pageNum + 1 })} className="min-h-11 rounded-lg border border-slate-300 px-4 font-semibold disabled:opacity-50">Next</button></div></div>}
    </section>
    <AlertDialog.Root open={pendingWindow !== null} onOpenChange={(open) => { if (!open) { setPendingWindow(null); setError(""); } }}>
      <AlertDialog.Content maxWidth="450px">
        <AlertDialog.Title>{pendingWindow?.id.endsWith(":end") ? "End maintenance now?" : pendingWindow?.force ? "Stop and delete this window?" : "Delete this maintenance window?"}</AlertDialog.Title>
        <AlertDialog.Description size="2">{pendingWindow?.id.endsWith(":end") ? "Checks will resume immediately and an immediate check will run for each monitor." : pendingWindow?.force ? "Maintenance will stop immediately. Checks will resume for its monitors." : `Delete “${pendingWindow?.title ?? "this window"}”? This cannot be undone.`}</AlertDialog.Description>
        {error && <p role="alert" className="mt-3 text-sm text-red-800">{error}</p>}
        <div className="mt-5 flex justify-end gap-2"><AlertDialog.Cancel><button type="button" className="min-h-11 rounded-lg border border-slate-300 px-4 font-semibold">Cancel</button></AlertDialog.Cancel><button type="button" disabled={mutations.pending || !pendingWindow} onClick={() => void confirmAction()} className="min-h-11 rounded-lg bg-red-700 px-4 font-semibold text-white disabled:opacity-60">{mutations.pending ? "Working…" : pendingWindow?.id.endsWith(":end") ? "End now" : "Delete window"}</button></div>
      </AlertDialog.Content>
    </AlertDialog.Root>
  </main>;
}
