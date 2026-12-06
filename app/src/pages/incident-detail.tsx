import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import {
  AddNoteForm,
  IncidentStatusBadge,
  IncidentTimeline,
} from "../components/incidents";
import { WorkspaceNavigation } from "../components/workspace-navigation";
import {
  useAcknowledgeIncident,
  useAddIncidentNote,
  useIncident,
} from "../hooks/useIncidents";
import { ApiError } from "../lib/apiClient";
import { useAuth } from "../context/useAuth";
import type { IncidentTimelineEntry } from "../lib/incidentApi";
import {
  formatAbsoluteTime,
  formatIncidentDuration,
  formatRelativeTime,
  getCauseLabel,
} from "../lib/incidentAlertHelpers";

export function IncidentDetailPage() {
  const { id = "" } = useParams();
  const { user } = useAuth();
  const {
    incident,
    loading,
    error,
    notFound,
    updatedAt,
    refresh,
  } = useIncident(id);
  const acknowledgeAction = useAcknowledgeIncident();
  const noteAction = useAddIncidentNote();
  const [notice, setNotice] = useState<{ text: string; tone: "success" | "error" } | null>(null);
  const [optimisticNotes, setOptimisticNotes] = useState<IncidentTimelineEntry[]>([]);
  const [now, setNow] = useState(0);
  const activeIncidentId = incident?._id;
  const incidentIsActive =
    incident?.status === "open" || incident?.status === "acknowledged";

  useEffect(() => {
    if (!activeIncidentId || !incidentIsActive) return;
    const update = () => setNow(Date.now());
    const initial = window.setTimeout(update, 0);
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => {
      window.clearTimeout(initial);
      window.clearInterval(timer);
    };
  }, [activeIncidentId, incidentIsActive]);

  const timeline = useMemo(() => {
    const entries = [...(incident?.timeline ?? []), ...optimisticNotes];
    return entries.sort((left, right) => Date.parse(right.at) - Date.parse(left.at));
  }, [incident?.timeline, optimisticNotes]);

  const monitor =
    incident && typeof incident.monitor === "object" ? incident.monitor : null;
  const currentDuration = incident
    ? incident.status === "resolved"
      ? formatIncidentDuration(
          incident.durationSec ??
            (incident.resolvedAt
              ? Math.floor(
                  (Date.parse(incident.resolvedAt) -
                    Date.parse(incident.startedAt)) /
                    1000,
                )
              : 0),
        )
      : formatIncidentDuration(
          now === 0
            ? 0
            : Math.max(
                0,
                Math.floor((now - Date.parse(incident.startedAt)) / 1000),
              ),
          true,
        )
    : "—";

  const handleAcknowledge = async () => {
    if (!incident) return;
    setNotice(null);
    try {
      await acknowledgeAction.acknowledge(incident._id);
      setNotice({ text: "Incident acknowledged.", tone: "success" });
      refresh();
    } catch (actionError: unknown) {
      if (actionError instanceof ApiError && actionError.status === 409) {
        await refresh();
        setNotice({ text: "Already acknowledged.", tone: "success" });
      } else {
        setNotice({
          text: actionError instanceof Error ? actionError.message : "Could not acknowledge this incident.",
          tone: "error",
        });
      }
    }
  };

  const handleAddNote = async (message: string) => {
    if (!incident) return;
    const optimistic: IncidentTimelineEntry = {
      at: new Date().toISOString(),
      type: "note",
      message,
      by: user?.id ?? "current-user",
    };
    setOptimisticNotes((current) => [optimistic, ...current]);
    setNotice(null);
    try {
      await noteAction.addNote(incident._id, message);
      setOptimisticNotes((current) => current.filter((entry) => entry !== optimistic));
      setNotice({ text: "Note added.", tone: "success" });
      refresh();
    } catch (actionError: unknown) {
      setOptimisticNotes((current) => current.filter((entry) => entry !== optimistic));
      const messageText =
        actionError instanceof Error ? actionError.message : "Could not add this note.";
      setNotice({ text: messageText, tone: "error" });
      throw actionError;
    }
  };

  if (notFound) {
    return (
      <main className="min-h-screen bg-slate-50">
        <PageHeader />
        <section className="mx-auto max-w-3xl px-4 py-16 sm:px-8">
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
            <h1 className="text-2xl font-semibold text-slate-950">Incident not found</h1>
            <p className="mt-2 text-sm text-slate-600">This incident may have been deleted, or you may not have access to it.</p>
            <Link to="/incidents" className="mt-6 inline-flex min-h-11 items-center rounded-lg bg-blue-700 px-5 font-semibold text-white hover:bg-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">
              Return to incidents
            </Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-screen overflow-x-hidden bg-slate-50">
      <PageHeader />
      <section className="mx-auto max-w-7xl px-4 py-7 sm:px-8 sm:py-10">
        <Link to="/incidents" className="inline-flex min-h-11 items-center text-sm font-semibold text-blue-800 hover:text-blue-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">
          ← All incidents
        </Link>
        {loading && !incident ? (
          <div aria-label="Loading incident" className="mt-5 space-y-4">
            <div className="h-28 animate-pulse rounded-xl bg-slate-200" />
            <div className="h-64 animate-pulse rounded-xl bg-slate-200" />
          </div>
        ) : incident ? (
          <>
            <div className="mt-4 flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-3">
                  <h1 className="text-3xl font-semibold tracking-tight text-slate-950">
                    {monitor ? (
                      <Link
                        to={`/dashboard/monitors/${encodeURIComponent(monitor._id)}`}
                        className="break-words hover:text-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                      >
                        {monitor.name}
                      </Link>
                    ) : "Incident"}
                  </h1>
                  <IncidentStatusBadge status={incident.status} />
                </div>
                <p className="mt-2 text-sm font-medium text-slate-700">{getCauseLabel(incident.cause)}</p>
                {monitor?.url && (
                  <p className="mt-1 max-w-full truncate text-sm text-slate-500" title={monitor.url}>{monitor.url}</p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {incident.status === "open" && (
                  <button
                    type="button"
                    onClick={() => void handleAcknowledge()}
                    disabled={acknowledgeAction.pending}
                    className="min-h-11 rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                  >
                    {acknowledgeAction.pending ? "Acknowledging…" : "Acknowledge"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={refresh}
                  className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                >
                  Refresh
                </button>
              </div>
            </div>

            {error && (
              <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
                <p>{error}</p>
                <button type="button" onClick={refresh} className="mt-2 min-h-11 font-semibold underline">Retry incident</button>
              </div>
            )}
            {notice && (
              <p role={notice.tone === "error" ? "alert" : "status"} className={`mt-4 rounded-lg border p-3 text-sm ${notice.tone === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-red-200 bg-red-50 text-red-900"}`}>
                {notice.text}
              </p>
            )}
            <p className="mt-3 text-xs text-slate-500" aria-live="polite">
              {updatedAt ? `Updated ${formatRelativeTime(updatedAt)}` : "Waiting for update"}
            </p>

            <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(18rem,0.7fr)]">
              <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="text-lg font-semibold text-slate-950">Incident facts</h2>
                <dl className="mt-4 grid gap-4 sm:grid-cols-2">
                  <Fact label="Started">
                    <time dateTime={incident.startedAt} title={formatAbsoluteTime(incident.startedAt)}>{formatRelativeTime(incident.startedAt)}</time>
                  </Fact>
                  <Fact label="Acknowledged">
                    {incident.acknowledgedAt ? (
                      <>
                        <time dateTime={incident.acknowledgedAt} title={formatAbsoluteTime(incident.acknowledgedAt)}>{formatRelativeTime(incident.acknowledgedAt)}</time>
                        {incident.acknowledgedBy && (
                          <span className="block text-xs text-slate-500">
                            By {incident.acknowledgedBy === user?.id && user?.name ? user.name : "an account user"}
                          </span>
                        )}
                      </>
                    ) : "Not acknowledged"}
                  </Fact>
                  <Fact label="Resolved">
                    {incident.resolvedAt ? (
                      <time dateTime={incident.resolvedAt} title={formatAbsoluteTime(incident.resolvedAt)}>{formatRelativeTime(incident.resolvedAt)}</time>
                    ) : "Ongoing"}
                  </Fact>
                  <Fact label="Duration">{currentDuration}</Fact>
                  <Fact label="Failed checks">{incident.failedChecks}</Fact>
                </dl>
              </section>

              <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                <h2 className="text-lg font-semibold text-slate-950">Add an update</h2>
                <div className="mt-4">
                  <AddNoteForm
                    disabled={incident.status === "resolved"}
                    pending={noteAction.pending}
                    onSubmit={handleAddNote}
                  />
                </div>
              </section>
            </div>

            <section className="mt-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-semibold text-slate-950">Timeline</h2>
                <button type="button" onClick={refresh} className="min-h-11 rounded-lg px-3 text-sm font-semibold text-blue-800 hover:bg-blue-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">
                  Refresh timeline
                </button>
              </div>
              {loading && timeline.length === 0 ? (
                <div aria-label="Loading timeline" className="mt-5 space-y-3">
                  <div className="h-14 animate-pulse rounded bg-slate-100" />
                  <div className="h-14 animate-pulse rounded bg-slate-100" />
                  <div className="h-14 animate-pulse rounded bg-slate-100" />
                </div>
              ) : (
                <div className="mt-5">
                  <IncidentTimeline
                    entries={timeline}
                    currentUserId={user?.id}
                    currentUserName={user?.name}
                  />
                </div>
              )}
            </section>
          </>
        ) : (
          <section role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-900">
            <p>{error || "Could not load this incident."}</p>
            <button type="button" onClick={refresh} className="mt-2 min-h-11 font-semibold underline">Retry</button>
          </section>
        )}
      </section>
    </main>
  );
}

function PageHeader() {
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-8">
        <Link to="/dashboard" className="flex min-h-11 items-center gap-2 text-lg font-bold tracking-tight text-slate-900">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-700 text-sm text-white">P</span>
          Pulse<span className="-ml-2 text-violet-700">Check</span>
        </Link>
        <WorkspaceNavigation />
      </div>
    </header>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-1 break-words text-sm font-medium text-slate-900">{children}</dd>
    </div>
  );
}
