import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { MaintenanceForm, formPayload } from "../components/maintenance-form";
import { WorkspaceNavigation } from "../components/workspace-navigation";
import { useMaintenanceMutations, useMaintenanceWindow } from "../hooks/useMaintenanceWindows";
import { ApiError } from "../lib/apiClient";
import type { WindowFormErrors } from "../lib/maintenanceWindowHelpers";
import type { MaintenanceWindow } from "../lib/maintenanceWindowsApi";

function mapServerErrors(error: unknown): WindowFormErrors {
  if (!(error instanceof ApiError)) return {};
  const result: WindowFormErrors = {};
  const fields = ["title", "description", "monitors", "startsAt", "endsAt", "suppressAlerts"] as const;
  for (const item of error.errors ?? []) {
    const path = item.field.split(".").at(-1) ?? item.field;
    const field = fields.find((candidate) => path === candidate || path.startsWith(`${candidate}[`))
      ?? fields.find((candidate) => item.field.includes(candidate));
    if (field) result[field] = item.message;
  }
  return result;
}

export function MaintenanceWindowFormPage() {
  const { id = "" } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const detail = useMaintenanceWindow(id);
  const mutations = useMaintenanceMutations();
  const [serverErrors, setServerErrors] = useState<WindowFormErrors>({});
  const [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);
  const updateDirty = useCallback((value: boolean) => setDirty(value), []);
  useEffect(() => {
    if (!dirty) return;
    const guard = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    const confirmNavigation = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a[href]");
      if (!(anchor instanceof HTMLAnchorElement) || anchor.origin !== window.location.origin) return;
      if (!window.confirm("You have unsaved changes. Leave this page?")) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    const confirmHistoryNavigation = (event: PopStateEvent) => {
      if (!window.confirm("You have unsaved changes. Leave this page?")) {
        event.stopImmediatePropagation();
        window.history.pushState({ maintenanceFormGuard: true }, "", window.location.href);
      }
    };
    window.addEventListener("beforeunload", guard);
    document.addEventListener("click", confirmNavigation, true);
    window.addEventListener("popstate", confirmHistoryNavigation, true);
    return () => {
      window.removeEventListener("beforeunload", guard);
      document.removeEventListener("click", confirmNavigation, true);
      window.removeEventListener("popstate", confirmHistoryNavigation, true);
    };
  }, [dirty]);
  const submit = async (values: Parameters<typeof formPayload>[0]) => {
    setError(""); setServerErrors({});
    try {
      const payload = formPayload(values);
      if (isEdit && detail.window?.status === "active") {
        await mutations.update(id, { title: payload.title, description: payload.description, endsAt: payload.endsAt });
      } else if (isEdit) await mutations.update(id, payload);
      else await mutations.create(payload);
      navigate("/maintenance", { replace: true, state: { notice: isEdit ? "Maintenance window updated." : "Maintenance window scheduled." } });
    } catch (submitError: unknown) {
      setServerErrors(mapServerErrors(submitError));
      setError(submitError instanceof ApiError && submitError.status === 403 ? `${submitError.message} Complete or delete an upcoming window to continue.` : submitError instanceof ApiError && submitError.status === 409 ? submitError.message : submitError instanceof Error ? submitError.message : "Could not save the maintenance window.");
    }
  };
  const loading = isEdit && detail.loading;
  const windowData: MaintenanceWindow | null = detail.window;
  return <main className="min-h-screen min-w-0 overflow-x-hidden bg-slate-50"><header className="border-b border-slate-200 bg-white"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-8"><Link to="/dashboard" className="min-h-11 flex items-center gap-2 text-lg font-bold text-slate-900"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-700 text-sm text-white">P</span>Pulse<span className="-ml-2 text-violet-700">Check</span></Link><WorkspaceNavigation /></div></header><section className="mx-auto max-w-3xl px-4 py-7 sm:px-8 sm:py-10"><Link to="/maintenance" className="inline-flex min-h-11 items-center font-semibold text-blue-800 underline">← Maintenance windows</Link><h1 className="mt-3 text-3xl font-semibold text-slate-950">{windowData?.status === "completed" ? "Maintenance window details" : isEdit ? "Edit maintenance window" : "Schedule maintenance"}</h1>
    {loading && <div className="mt-5 space-y-3" aria-label="Loading maintenance window"><div className="h-10 animate-pulse rounded bg-slate-200"/><div className="h-40 animate-pulse rounded bg-slate-200"/></div>}
    {isEdit && detail.error && <div className="mt-5 rounded-xl border border-red-200 bg-white p-5" role="alert"><p className="font-semibold text-red-900">{detail.notFound ? "Maintenance window not found" : "Could not load maintenance window"}</p><p className="mt-1 text-sm text-slate-700">{detail.error}</p><div className="mt-3 flex gap-3">{!detail.notFound && <button type="button" onClick={detail.refresh} className="min-h-11 font-semibold text-blue-800 underline">Retry</button>}<Link to="/maintenance" className="min-h-11 font-semibold text-blue-800 underline">Back to maintenance</Link></div></div>}
    {error && <p role="alert" className="mt-5 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-950">{error}</p>}
    {!loading && (!isEdit || windowData) && <div className="mt-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-7"><MaintenanceForm key={windowData?._id ?? "new"} initial={windowData ?? undefined} onSubmit={submit} submitting={mutations.pending} serverErrors={serverErrors} onDirtyChange={updateDirty}/></div>}
  </section></main>;
}
