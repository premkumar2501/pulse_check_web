import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { monitorApi, type Monitor } from "../lib/monitorApi";
import type { MaintenanceWindow } from "../lib/maintenanceWindowsApi";
import { editableFieldsForStatus, formatWindowDuration, localDateTimeToUtcIso, localTimeZoneLabel, utcIsoToLocalDateTime, validateMaintenanceWindow, type WindowFormErrors, type WindowFormValues } from "../lib/maintenanceWindowHelpers";

const blankValues: WindowFormValues = { title: "", description: "", monitors: [], startsAt: "", endsAt: "", suppressAlerts: true };
const controlClass = "min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700";

export function MonitorMultiSelect({ monitors, selected, onChange, error, disabled = false }: { monitors: Monitor[]; selected: string[]; onChange: (ids: string[]) => void; error?: string; disabled?: boolean }) {
  const [query, setQuery] = useState("");
  const filtered = monitors.filter((monitor) => monitor.name.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  const toggle = (id: string) => onChange(selected.includes(id) ? selected.filter((item) => item !== id) : selected.length < 50 ? [...selected, id] : selected);
  return <div><label htmlFor="monitor-search" className="mb-1 block text-sm font-semibold text-slate-800">Monitors</label>
    <input id="monitor-search" value={query} disabled={disabled} onChange={(event) => setQuery(event.target.value)} placeholder="Search monitors" className={controlClass} aria-describedby={error ? "monitors-error" : undefined} />
    <div className="mt-2 flex flex-wrap gap-2"><button type="button" disabled={disabled} className="min-h-11 rounded-md border border-slate-300 px-3 text-sm font-semibold disabled:opacity-50" onClick={() => onChange(filtered.slice(0, 50).map((monitor) => monitor._id))}>Select all shown</button><button type="button" disabled={disabled} className="min-h-11 rounded-md border border-slate-300 px-3 text-sm font-semibold disabled:opacity-50" onClick={() => onChange([])}>Clear</button></div>
    <div className="mt-2 max-h-52 overflow-y-auto rounded-lg border border-slate-200" role="group" aria-label="Available monitors">{filtered.map((monitor) => <label key={monitor._id} className="flex min-h-11 cursor-pointer items-center gap-3 border-b border-slate-100 px-3 last:border-b-0"><input type="checkbox" disabled={disabled} checked={selected.includes(monitor._id)} onChange={() => toggle(monitor._id)} className="h-4 w-4 accent-blue-700" /><span className="min-w-0 flex-1 truncate" title={monitor.name}>{monitor.name}</span><span className="shrink-0 text-xs text-slate-600">{monitor.isPaused ? "Paused" : monitor.status}</span></label>)}{filtered.length === 0 && <p className="p-3 text-sm text-slate-600">No monitors match this search.</p>}</div>
    {selected.length > 0 && <div className="mt-2 flex flex-wrap gap-2" aria-label="Selected monitors">{selected.map((id) => { const monitor = monitors.find((item) => item._id === id); return <button key={id} type="button" disabled={disabled} title={monitor?.name ?? "Monitor"} onClick={() => toggle(id)} className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3 text-sm font-medium text-blue-950 disabled:opacity-70"><span className="max-w-48 truncate">{monitor?.name ?? "Selected monitor"}</span>{!disabled && <><span aria-hidden="true">×</span><span className="sr-only">Remove {monitor?.name ?? "monitor"}</span></>}</button>; })}</div>}
    {error && <p id="monitors-error" className="mt-1 text-sm font-medium text-red-800">{error}</p>}
    {monitors.length === 0 && <p className="mt-2 text-sm text-slate-600">No monitors yet. <Link className="font-semibold text-blue-800 underline" to="/dashboard">Create a monitor</Link></p>}
  </div>;
}

export function MaintenanceForm({ initial, onSubmit, submitting, serverErrors, onDirtyChange }: {
  initial?: MaintenanceWindow;
  onSubmit: (values: WindowFormValues) => Promise<void>;
  submitting: boolean;
  serverErrors: WindowFormErrors;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const active = initial?.status === "active";
  const completed = initial?.status === "completed";
  const allowed = editableFieldsForStatus(initial?.status ?? "new");
  const [values, setValues] = useState<WindowFormValues>(() => initial ? {
    title: initial.title, description: initial.description ?? "", monitors: initial.monitors.map((monitor) => monitor._id), startsAt: utcIsoToLocalDateTime(initial.startsAt), endsAt: utcIsoToLocalDateTime(initial.endsAt), suppressAlerts: initial.suppressAlerts,
  } : blankValues);
  const [monitors, setMonitors] = useState<Monitor[]>([]);
  const [monitorError, setMonitorError] = useState("");
  const [monitorLoading, setMonitorLoading] = useState(true);
  const [monitorReload, setMonitorReload] = useState(0);
  const [errors, setErrors] = useState<WindowFormErrors>({});
  const [overlapWarning, setOverlapWarning] = useState(false);
  const [otherWindows, setOtherWindows] = useState<MaintenanceWindow[]>([]);
  const dirty = useMemo(() => Boolean(initial && (values.title !== initial.title || values.description !== (initial.description ?? "") || values.startsAt !== utcIsoToLocalDateTime(initial.startsAt) || values.endsAt !== utcIsoToLocalDateTime(initial.endsAt) || values.suppressAlerts !== initial.suppressAlerts || values.monitors.join(",") !== initial.monitors.map((monitor) => monitor._id).join(","))) || !initial && (values.title !== "" || values.description !== "" || values.monitors.length > 0 || values.startsAt !== "" || values.endsAt !== "" || !values.suppressAlerts), [initial, values]);
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  useEffect(() => {
    let alive = true;
    const load = async () => {
      setMonitorLoading(true); setMonitorError("");
      try {
        const first = await monitorApi.list({ page: 1, limit: 50, search: "", status: "", tag: "", sortBy: "name", order: "asc" });
        const pages = await Promise.all(Array.from({ length: Math.max(0, first.meta.totalPages - 1) }, (_, index) => monitorApi.list({ page: index + 2, limit: 50, search: "", status: "", tag: "", sortBy: "name", order: "asc" })));
        if (alive) setMonitors([...first.items, ...pages.flatMap((page) => page.items)]);
      } catch (error: unknown) { if (alive) setMonitorError(error instanceof Error ? error.message : "Could not load monitors."); }
      finally { if (alive) setMonitorLoading(false); }
    };
    void load(); return () => { alive = false; };
  }, [monitorReload]);
  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const [activePage, upcomingPage] = await Promise.all([
          import("../lib/maintenanceWindowsApi").then(({ maintenanceWindowsApi }) => maintenanceWindowsApi.list({ status: "active", limit: 50 })),
          import("../lib/maintenanceWindowsApi").then(({ maintenanceWindowsApi }) => maintenanceWindowsApi.list({ status: "upcoming", limit: 50 })),
        ]);
        if (alive) setOtherWindows([...activePage.items, ...upcomingPage.items].filter((item) => item._id !== initial?._id));
      } catch { /* Overlap detection is advisory. */ }
    };
    void load(); return () => { alive = false; };
  }, [initial?._id]);
  useEffect(() => {
    const start = new Date(values.startsAt).getTime(); const end = new Date(values.endsAt).getTime();
    setOverlapWarning(Number.isFinite(start) && Number.isFinite(end) && otherWindows.some((item) => item.monitors.some((monitor) => values.monitors.includes(monitor._id)) && new Date(item.startsAt).getTime() < end && start < new Date(item.endsAt).getTime()));
  }, [otherWindows, values]);
  const set = <K extends keyof WindowFormValues>(key: K, value: WindowFormValues[K]) => setValues((current) => ({ ...current, [key]: value }));
  const runSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors = validateMaintenanceWindow(values);
    if (active && values.endsAt && new Date(values.endsAt).getTime() <= Date.now()) nextErrors.endsAt = "The end time must be in the future while maintenance is running.";
    setErrors(nextErrors); if (Object.keys(nextErrors).length) return;
    await onSubmit(values);
  };
  const fieldError = (field: keyof WindowFormValues) => errors[field] ?? serverErrors[field];
  const fieldClass = "mt-1 " + controlClass;
  const duration = values.startsAt && values.endsAt ? formatWindowDuration(new Date(values.startsAt), new Date(values.endsAt)) : "—";
  const timeInput = (field: "startsAt" | "endsAt", label: string, disabled: boolean) => <div><label htmlFor={field} className="block text-sm font-semibold text-slate-800">{label}</label><p className="mt-1 text-xs text-slate-600">{localTimeZoneLabel(values[field] && Number.isFinite(new Date(values[field]).getTime()) ? new Date(values[field]) : new Date())}</p><input id={field} type="datetime-local" value={values[field]} disabled={disabled || completed} onChange={(event) => set(field, event.target.value)} className={fieldClass} aria-describedby={fieldError(field) ? `${field}-error` : undefined} />{fieldError(field) && <p id={`${field}-error`} className="mt-1 text-sm text-red-800">{fieldError(field)}</p>}</div>;
  return <form onSubmit={(event) => void runSubmit(event)} className="space-y-6">
    {active && <p className="rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-sm text-indigo-950">Only the title, description, and end time can change while maintenance is running.</p>}
    <div><label htmlFor="title" className="block text-sm font-semibold text-slate-800">Title <span aria-hidden="true">*</span></label><input id="title" maxLength={100} value={values.title} disabled={!allowed.has("title")} onChange={(event) => set("title", event.target.value)} className={fieldClass} aria-describedby={fieldError("title") ? "title-error" : "title-count"} /><p id="title-count" className="mt-1 text-right text-xs text-slate-600">{values.title.length}/100</p>{fieldError("title") && <p id="title-error" className="text-sm text-red-800">{fieldError("title")}</p>}</div>
    <div><label htmlFor="description" className="block text-sm font-semibold text-slate-800">Description</label><textarea id="description" rows={3} maxLength={500} value={values.description} disabled={!allowed.has("description")} onChange={(event) => set("description", event.target.value)} className={fieldClass} aria-describedby={fieldError("description") ? "description-error" : "description-count"} /><p id="description-count" className="mt-1 text-right text-xs text-slate-600">{values.description.length}/500</p>{fieldError("description") && <p id="description-error" className="text-sm text-red-800">{fieldError("description")}</p>}</div>
    {(allowed.has("monitors") || active) && <div>{monitorLoading ? <p className="text-sm text-slate-600">Loading monitors…</p> : monitorError ? <p className="text-sm text-red-800" role="alert">{monitorError} <button type="button" className="font-semibold underline" onClick={() => setMonitorReload((version) => version + 1)}>Retry</button></p> : <MonitorMultiSelect monitors={monitors} selected={values.monitors} onChange={(ids) => set("monitors", ids)} error={fieldError("monitors")} disabled={active} />}{fieldError("monitors") && monitors.length > 0 && <span className="sr-only">{fieldError("monitors")}</span>}</div>}
    <div className="grid gap-5 sm:grid-cols-2">{timeInput("startsAt", "Starts at", !allowed.has("startsAt"))}{timeInput("endsAt", "Ends at", !allowed.has("endsAt"))}</div>
    {allowed.has("startsAt") && <div className="flex flex-wrap gap-2"><button type="button" className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-semibold" onClick={() => { const now = new Date(); now.setSeconds(0, 0); now.setMinutes(now.getMinutes() + 1); set("startsAt", utcIsoToLocalDateTime(now.toISOString())); }}>Start now</button>{[30, 60, 120, 240, 480, 1440].map((minutes) => <button key={minutes} type="button" className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-semibold" onClick={() => { if (!values.startsAt) return; const end = new Date(values.startsAt); end.setMinutes(end.getMinutes() + minutes); set("endsAt", utcIsoToLocalDateTime(end.toISOString())); }}>{minutes < 60 ? `${minutes} min` : minutes % 60 === 0 && minutes < 1440 ? `${minutes / 60} h` : "24 h"}</button>)}</div>}
    {(allowed.has("suppressAlerts") || active) && <div><label className="flex min-h-11 items-start gap-3 text-sm font-semibold text-slate-800"><input type="checkbox" checked={values.suppressAlerts} disabled={!allowed.has("suppressAlerts")} onChange={(event) => set("suppressAlerts", event.target.checked)} className="mt-1 h-4 w-4 accent-blue-700" />Mute alerts during this window</label><p className="ml-7 text-sm text-slate-600">No alerts are sent and no incidents open while this window is active.</p></div>}
    {overlapWarning && <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950" role="status">One or more selected monitors already have another window that overlaps this time.</p>}
    <section className="rounded-lg border border-slate-200 bg-slate-50 p-4" aria-live="polite"><h2 className="text-sm font-semibold text-slate-900">Schedule summary</h2><p className="mt-1 text-sm text-slate-700">{values.startsAt && values.endsAt ? `${new Date(values.startsAt).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" })}, ${new Date(values.startsAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} to ${new Date(values.endsAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} (${duration}) for ${values.monitors.length} monitors` : "Choose a start and end time to preview the window."}</p></section>
    {completed ? <p className="text-sm text-slate-600">Completed maintenance windows are read-only.</p> : <button type="submit" disabled={submitting || monitorLoading || (!initial && monitors.length === 0)} className="min-h-11 rounded-lg bg-blue-700 px-5 font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">{submitting ? "Saving…" : initial ? "Save changes" : "Schedule maintenance"}</button>}
  </form>;
}

export function formPayload(values: WindowFormValues) {
  return { title: values.title.trim(), description: values.description.trim(), monitors: values.monitors, startsAt: localDateTimeToUtcIso(values.startsAt), endsAt: localDateTimeToUtcIso(values.endsAt), suppressAlerts: values.suppressAlerts };
}
