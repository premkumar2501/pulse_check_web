import { useState } from "react";
import { AlertDialog } from "@radix-ui/themes";
import { Link, useNavigate, useParams } from "react-router-dom";
import { MaintenanceStatusBadge } from "../components/maintenance-windows";
import { WorkspaceNavigation } from "../components/workspace-navigation";
import { useMaintenanceMutations, useMaintenanceWindow } from "../hooks/useMaintenanceWindows";
import { ApiError } from "../lib/apiClient";
import { formatWindowDuration } from "../lib/maintenanceWindowHelpers";
import type { MaintenanceWindow } from "../lib/maintenanceWindowsApi";

type Confirmation = "end" | "delete" | "force-delete" | null;
export function MaintenanceWindowDetailPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const detail = useMaintenanceWindow(id);
  const mutations = useMaintenanceMutations();
  const [confirmation, setConfirmation] = useState<Confirmation>(null);
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const item: MaintenanceWindow | null = detail.window;
  const date = (value: string) => <time dateTime={value} title={`UTC: ${new Date(value).toISOString()}`}>{new Date(value).toLocaleString()}</time>;
  const runAction = async () => {
    if (!confirmation) return;
    setActionError(""); setNotice("");
    try {
      if (confirmation === "end") {
        await mutations.endNow(id);
        setNotice("Maintenance ended. Checks will resume immediately.");
        detail.refresh();
      } else {
        await mutations.remove(id, confirmation === "force-delete");
        navigate("/maintenance", { replace: true, state: { notice: "Maintenance window deleted." } });
      }
      setConfirmation(null);
    } catch (error: unknown) {
      if (confirmation === "end" && error instanceof ApiError && error.status === 409) {
        setNotice("This window already ended."); detail.refresh(); setConfirmation(null);
      } else setActionError(error instanceof Error ? error.message : "The action could not be completed.");
    }
  };
  return <main className="min-h-screen min-w-0 overflow-x-hidden bg-slate-50"><header className="border-b border-slate-200 bg-white"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-8"><Link to="/dashboard" className="min-h-11 flex items-center gap-2 text-lg font-bold text-slate-900"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-700 text-sm text-white">P</span>Pulse<span className="-ml-2 text-violet-700">Check</span></Link><WorkspaceNavigation /></div></header><section className="mx-auto max-w-4xl px-4 py-7 sm:px-8 sm:py-10"><Link to="/maintenance" className="inline-flex min-h-11 items-center font-semibold text-blue-800 underline">← Maintenance windows</Link>
    {detail.loading && !item && <div className="mt-5 space-y-3" aria-label="Loading maintenance window"><div className="h-10 animate-pulse rounded bg-slate-200"/><div className="h-56 animate-pulse rounded-xl bg-slate-200"/></div>}
    {detail.error && <section className="mt-5 rounded-xl border border-red-200 bg-white p-6" role="alert"><h1 className="text-xl font-semibold text-slate-950">{detail.notFound ? "Maintenance window not found" : "Unable to load maintenance window"}</h1><p className="mt-2 text-slate-700">{detail.error}</p>{!detail.notFound && <button type="button" onClick={detail.refresh} className="mt-3 min-h-11 font-semibold text-blue-800 underline">Retry</button>}<Link to="/maintenance" className="mt-3 block min-h-11 font-semibold text-blue-800 underline">Back to maintenance windows</Link></section>}
    {item && <><div className="mt-5 flex flex-wrap items-start justify-between gap-4"><div className="min-w-0"><MaintenanceStatusBadge status={item.status}/><h1 title={item.title} className="mt-3 max-w-full truncate text-3xl font-semibold tracking-tight text-slate-950">{item.title}</h1></div><div className="flex flex-wrap gap-2">{item.status !== "completed" && <Link to={`/maintenance/${encodeURIComponent(item._id)}/edit`} className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-4 font-semibold text-slate-800">Edit</Link>}{item.status === "active" && <button type="button" onClick={() => setConfirmation("end")} className="min-h-11 rounded-lg border border-indigo-300 bg-white px-4 font-semibold text-indigo-950">End now</button>}<button type="button" onClick={() => setConfirmation(item.status === "active" ? "force-delete" : "delete")} className="min-h-11 rounded-lg border border-red-300 bg-white px-4 font-semibold text-red-900">Delete</button></div></div>
      <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7"><dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2"><div className="sm:col-span-2"><dt className="text-sm font-semibold text-slate-600">Description</dt><dd className="mt-1 whitespace-pre-wrap break-words text-slate-900">{item.description || "No description provided."}</dd></div><div><dt className="text-sm font-semibold text-slate-600">Starts</dt><dd className="mt-1 text-slate-900">{date(item.startsAt)}</dd></div><div><dt className="text-sm font-semibold text-slate-600">Ends</dt><dd className="mt-1 text-slate-900">{date(item.endsAt)}</dd></div><div><dt className="text-sm font-semibold text-slate-600">Duration</dt><dd className="mt-1 text-slate-900">{formatWindowDuration(item.startsAt, item.endsAt)}</dd></div><div><dt className="text-sm font-semibold text-slate-600">Alerts</dt><dd className="mt-1 text-slate-900">{item.suppressAlerts ? "◉ Alerts muted" : "Alerts enabled"}</dd></div><div><dt className="text-sm font-semibold text-slate-600">Monitors</dt><dd className="mt-1 flex flex-wrap gap-2">{item.monitors.map((monitor) => <Link key={monitor._id} title={monitor.name} to={`/dashboard/monitors/${encodeURIComponent(monitor._id)}`} className="inline-flex min-h-11 max-w-full items-center truncate font-semibold text-blue-800 underline">{monitor.name}</Link>)}</dd></div>{item.endedEarlyAt && <div><dt className="text-sm font-semibold text-slate-600">Ended early at</dt><dd className="mt-1 text-slate-900">{date(item.endedEarlyAt)}</dd></div>}</dl></section>
      {notice && <p role="status" className="mt-4 rounded-lg border border-green-300 bg-green-50 p-3 text-sm text-green-950">{notice}</p>}
    </>}
  </section>
  <AlertDialog.Root open={confirmation !== null} onOpenChange={(open) => { if (!open) setConfirmation(null); }}><AlertDialog.Content maxWidth="450px"><AlertDialog.Title>{confirmation === "end" ? "End maintenance now?" : confirmation === "force-delete" ? "Stop and delete this active window?" : "Delete this maintenance window?"}</AlertDialog.Title><AlertDialog.Description size="2">{confirmation === "end" ? "Checks will resume immediately and an immediate check will run for each monitor." : confirmation === "force-delete" ? "Maintenance will stop immediately and checks will resume for the affected monitors." : "This will permanently delete the window."}</AlertDialog.Description>{actionError && <p role="alert" className="mt-3 text-sm text-red-800">{actionError}</p>}<div className="mt-5 flex justify-end gap-2"><AlertDialog.Cancel><button type="button" className="min-h-11 rounded-lg border border-slate-300 px-4 font-semibold">Cancel</button></AlertDialog.Cancel><button type="button" disabled={mutations.pending || !confirmation} onClick={() => void runAction()} className="min-h-11 rounded-lg bg-red-700 px-4 font-semibold text-white disabled:opacity-60">{mutations.pending ? "Working…" : confirmation === "end" ? "End now" : "Delete window"}</button></div></AlertDialog.Content></AlertDialog.Root>
  </main>;
}
