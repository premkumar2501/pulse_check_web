import { useEffect, useState, type FormEvent } from "react";
import {
  AlertDialog,
  Badge,
  Button,
  Callout,
  Dialog,
  Text,
} from "@radix-ui/themes";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { MonitorForm } from "../components/monitor-form";
import { WorkspaceNavigation } from "../components/workspace-navigation";
import { useAuth } from "../context/useAuth";
import { ApiError } from "../lib/apiClient";
import { formatAbsoluteTime, formatRelativeTime } from "../lib/monitorFormatters";
import { alertChannelsApi } from "../lib/alertChannelsApi";
import { useMaintenanceWindows } from "../hooks/useMaintenanceWindows";
import {
  monitorApi,
  type Monitor,
  type MonitorFilters,
  type MonitorStatus,
  type MonitorWriteInput,
} from "../lib/monitorApi";
import { CertificatesWidget } from "../components/ssl-monitoring";
import { sslIndicatorLabel } from "../lib/sslHelpers";

const initialFilters: MonitorFilters = {
  page: 1,
  limit: 10,
  search: "",
  status: "",
  tag: "",
  sortBy: "createdAt",
  order: "desc",
};

const statusColor: Record<
  MonitorStatus,
  "blue" | "green" | "red" | "orange" | "gray"
> = {
  pending: "blue",
  up: "green",
  down: "red",
  degraded: "orange",
  paused: "gray",
  maintenance: "gray",
};

function errorMessage(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : "Unable to reach the server. Check your connection and try again.";
}

function formatInterval(seconds: number): string {
  if (seconds % 3600 === 0) return `Every ${seconds / 3600} hours`;
  if (seconds % 60 === 0) return `Every ${seconds / 60} min`;
  return `Every ${seconds} sec`;
}

export function Dashboard() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [filters, setFilters] = useState(initialFilters);
  const [searchInput, setSearchInput] = useState("");
  const [tagInput, setTagInput] = useState("");
  const [statusInput, setStatusInput] = useState<MonitorStatus | "">("");
  const [items, setItems] = useState<Monitor[]>([]);
  const [meta, setMeta] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 0,
  });
  const [loading, setLoading] = useState(true);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [signingOut, setSigningOut] = useState(false);
  const [workingMonitorId, setWorkingMonitorId] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingMonitor, setEditingMonitor] = useState<Monitor | undefined>();
  const [pendingChannelAssignment, setPendingChannelAssignment] = useState<{
    monitorId: string;
    channelIds: string[];
  } | null>(null);
  const [assignmentError, setAssignmentError] = useState("");
  const [loadingEditor, setLoadingEditor] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Monitor | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const maintenance = useMaintenanceWindows({ page: 1, limit: 50, status: "active" });
  const upcomingMaintenance = useMaintenanceWindows({ page: 1, limit: 50, status: "upcoming" });
  const maintenanceMonitorIds = new Set(maintenance.items.flatMap((item) => item.monitors.map((monitor) => monitor._id)));

  const updateFilters = (
    update: (current: MonitorFilters) => MonitorFilters,
  ) => {
    setLoading(true);
    setError("");
    setFilters(update);
  };

  const reloadMonitors = () => {
    setLoading(true);
    setError("");
    setRefreshVersion((version) => version + 1);
  };

  useEffect(() => {
    let active = true;

    monitorApi
      .list(filters)
      .then((result) => {
        if (!active) return;
        setItems(result.items);
        setMeta(result.meta);
      })
      .catch((loadError: unknown) => {
        if (active) setError(errorMessage(loadError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [filters, refreshVersion]);

  useEffect(() => {
    const editId = searchParams.get("edit");
    if (!editId) return;
    let active = true;
    monitorApi.get(editId).then((monitor) => {
      if (!active) return;
      setEditingMonitor(monitor);
      setEditorOpen(true);
    }).catch((loadError: unknown) => {
      if (active) setError(errorMessage(loadError));
    });
    setSearchParams((current) => {
      current.delete("edit");
      return current;
    }, { replace: true });
    return () => { active = false; };
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    const refresh = () => {
      setLoading(true);
      setError("");
      setRefreshVersion((version) => version + 1);
    };
    document.addEventListener("pulse-monitors-changed", refresh);
    return () => document.removeEventListener("pulse-monitors-changed", refresh);
  }, []);

  useEffect(() => {
    const nextStart = upcomingMaintenance.items
      .map((item) => new Date(item.startsAt).getTime())
      .filter((start) => start > Date.now())
      .sort((left, right) => left - right)[0];
    if (nextStart === undefined) return;
    const timer = window.setTimeout(() => {
      if (document.visibilityState === "visible") maintenance.refresh();
    }, Math.max(0, nextStart - Date.now() + 25));
    return () => window.clearTimeout(timer);
  }, [maintenance.refresh, upcomingMaintenance.items]);

  const handleSignOut = async () => {
    setSigningOut(true);
    setError("");
    try {
      await signOut();
      navigate("/", { replace: true });
    } catch {
      navigate("/login", {
        replace: true,
        state: {
          notice:
            "You are signed out on this device, but server logout could not be confirmed.",
        },
      });
    }
  };

  const applyFilters = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    updateFilters((current) => ({
      ...current,
      page: 1,
      search: searchInput,
      tag: tagInput,
      status: statusInput,
    }));
  };

  const openCreate = () => {
    setEditingMonitor(undefined);
    setPendingChannelAssignment(null);
    setAssignmentError("");
    setEditorOpen(true);
    setError("");
  };

  const openEdit = async (monitor: Monitor) => {
    setError("");
    setPendingChannelAssignment(null);
    setAssignmentError("");
    setLoadingEditor(true);
    try {
      const fullMonitor = await monitorApi.get(monitor._id);
      setEditingMonitor(fullMonitor);
      setEditorOpen(true);
    } catch (loadError) {
      setError(errorMessage(loadError));
    } finally {
      setLoadingEditor(false);
    }
  };

  const finishMonitorSave = (isNew: boolean) => {
    setPendingChannelAssignment(null);
    setAssignmentError("");
    setEditorOpen(false);
    setEditingMonitor(undefined);
    setNotice(isNew ? "Monitor created and alert channels attached." : "Monitor updated.");
    if (isNew) updateFilters((current) => ({ ...current, page: 1 }));
    else reloadMonitors();
  };

  const saveMonitor = async (
    input: MonitorWriteInput,
    channelIds: string[],
  ) => {
    const isNew = !editingMonitor;
    const savedMonitor = editingMonitor
      ? await monitorApi.update(editingMonitor._id, input)
      : await monitorApi.create(input);
    try {
      await alertChannelsApi.setForMonitor(savedMonitor._id, channelIds);
    } catch (assignmentFailure: unknown) {
      setPendingChannelAssignment({
        monitorId: savedMonitor._id,
        channelIds,
      });
      setEditingMonitor({ ...savedMonitor, alertChannels: channelIds });
      setAssignmentError(errorMessage(assignmentFailure));
      throw new Error(
        "The monitor was saved, but alert channel assignment failed. Use Retry to attach the channels; the monitor will not be created again.",
        { cause: assignmentFailure },
      );
    }
    finishMonitorSave(isNew);
  };

  const retryChannelAssignment = async () => {
    if (!pendingChannelAssignment) return;
    setWorkingMonitorId(pendingChannelAssignment.monitorId);
    setAssignmentError("");
    try {
      await alertChannelsApi.setForMonitor(
        pendingChannelAssignment.monitorId,
        pendingChannelAssignment.channelIds,
      );
      setPendingChannelAssignment(null);
      setEditorOpen(false);
      setEditingMonitor(undefined);
      setNotice("Alert channels attached to the monitor.");
      reloadMonitors();
    } catch (assignmentFailure: unknown) {
      setAssignmentError(errorMessage(assignmentFailure));
    } finally {
      setWorkingMonitorId("");
    }
  };

  const changeMonitorState = async (monitor: Monitor) => {
    setWorkingMonitorId(monitor._id);
    setError("");
    setNotice("");
    try {
      if (monitor.isPaused) {
        await monitorApi.resume(monitor._id);
        setNotice(`${monitor.name} resumed.`);
      } else {
        await monitorApi.pause(monitor._id);
        setNotice(`${monitor.name} paused.`);
      }
      reloadMonitors();
    } catch (actionError) {
      setError(errorMessage(actionError));
    } finally {
      setWorkingMonitorId("");
    }
  };

  const deleteMonitor = async () => {
    if (!deleteTarget) return;
    setWorkingMonitorId(deleteTarget._id);
    setDeleteError("");
    setError("");
    setNotice("");
    try {
      await monitorApi.remove(deleteTarget._id);
      setNotice(`${deleteTarget.name} deleted.`);
      setDeleteTarget(null);
      if (items.length === 1 && filters.page > 1) {
        updateFilters((current) => ({ ...current, page: current.page - 1 }));
      } else {
        reloadMonitors();
      }
    } catch (deleteError) {
      setDeleteError(errorMessage(deleteError));
    } finally {
      setWorkingMonitorId("");
    }
  };

  const totalPages = meta.totalPages;

  return (
    <main className="min-h-screen bg-[#f7f8fc]">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-8">
          <Link to="/" className="flex items-center gap-2 text-lg font-bold tracking-tight text-slate-900">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-700 text-sm text-white">P</span>
            Pulse<span className="-ml-2 text-violet-700">Check</span>
          </Link>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <WorkspaceNavigation />
            <Button
              variant="soft"
              color="gray"
              onClick={handleSignOut}
              disabled={signingOut}
              className="!cursor-pointer"
            >
              {signingOut ? "Signing out..." : "Sign out"}
            </Button>
          </div>
        </div>
      </header>

      <section className="mx-auto max-w-7xl px-5 py-8 sm:px-8 sm:py-12">
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <p className="text-sm font-semibold text-violet-700">MONITORING</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
              Good to see you, {user?.name}
            </h1>
            <p className="mt-2 text-slate-600">
              Manage and review the health checks for your APIs.
            </p>
          </div>
          <Button
            onClick={openCreate}
            className="!h-11 !cursor-pointer !bg-violet-700 !px-5 hover:!bg-violet-800"
          >
            <span className="mr-1 text-lg leading-none">+</span> New monitor
          </Button>
        </div>

        <div className="mt-7 grid gap-4 sm:grid-cols-3">
          <SummaryCard label="Matching monitors" value={String(meta.total)} />
          <SummaryCard label="Under maintenance" value={String(maintenanceMonitorIds.size)} accent="amber" />
          <SummaryCard
            label="Email verification"
            value={user?.isEmailVerified ? "Verified" : "Not verified"}
            accent={user?.isEmailVerified ? "green" : "amber"}
          />
          <SummaryCard label="Account" value={user?.email ?? "—"} />
        </div>

        <CertificatesWidget />

        <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <form
            onSubmit={applyFilters}
            className="grid gap-3 md:grid-cols-[minmax(12rem,1fr)_12rem_12rem_auto_auto]"
          >
            <label className="space-y-1.5">
              <Text as="span" size="1" weight="medium" color="gray">Search monitors</Text>
              <input
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-100"
                placeholder="Search by name"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
              />
            </label>
            <label className="space-y-1.5">
              <Text as="span" size="1" weight="medium" color="gray">Status</Text>
              <select
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-100"
                value={statusInput}
                onChange={(event) =>
                  setStatusInput(event.target.value as MonitorStatus | "")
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
            <label className="space-y-1.5">
              <Text as="span" size="1" weight="medium" color="gray">Tag</Text>
              <input
                className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-100"
                placeholder="production"
                value={tagInput}
                onChange={(event) => setTagInput(event.target.value)}
              />
            </label>
            <label className="space-y-1.5">
              <Text as="span" size="1" weight="medium" color="gray">Sort by</Text>
              <select
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-100"
                value={filters.sortBy}
                onChange={(event) =>
                  updateFilters((current) => ({
                    ...current,
                    page: 1,
                    sortBy: event.target.value as MonitorFilters["sortBy"],
                  }))
                }
              >
                <option value="createdAt">Created date</option>
                <option value="name">Name</option>
                <option value="status">Status</option>
              </select>
            </label>
            <div className="flex items-end gap-2">
              <Button type="submit" className="!h-[42px] !cursor-pointer !bg-violet-700 hover:!bg-violet-800">
                Filter
              </Button>
              <Button
                type="button"
                variant="soft"
                color="gray"
                className="!h-[42px] !cursor-pointer"
                onClick={() => {
                  setSearchInput("");
                  setTagInput("");
                  setStatusInput("");
                  updateFilters(() => ({ ...initialFilters }));
                }}
              >
                Clear
              </Button>
            </div>
          </form>

          <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Your monitors</h2>
              <p className="mt-1 text-sm text-slate-500">
                {meta.total} {meta.total === 1 ? "monitor" : "monitors"} match your filters
              </p>
            </div>
            <label className="flex items-center gap-2 text-xs font-medium text-slate-500">
              Order
              <select
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-700"
                value={filters.order}
                onChange={(event) =>
                  updateFilters((current) => ({
                    ...current,
                    page: 1,
                    order: event.target.value as MonitorFilters["order"],
                  }))
                }
              >
                <option value="desc">Newest first</option>
                <option value="asc">Oldest first</option>
              </select>
            </label>
          </div>

          {error && (
            <Callout.Root color="red" className="mt-5">
              <Callout.Text>{error}</Callout.Text>
            </Callout.Root>
          )}
          {notice && (
            <Callout.Root color="green" className="mt-5">
              <Callout.Text>{notice}</Callout.Text>
            </Callout.Root>
          )}

          {loading ? (
            <div className="py-16 text-center text-sm text-slate-500">
              Loading your monitors...
            </div>
          ) : items.length === 0 ? (
            <div className="my-8 rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 px-6 py-14 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-100 text-xl text-violet-700">
                ◉
              </div>
              <h3 className="mt-4 text-base font-semibold text-slate-900">
                {meta.total === 0 ? "No monitors yet" : "No matching monitors"}
              </h3>
              <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
                {meta.total === 0
                  ? "Create your first monitor to start checking an API endpoint."
                  : "Try changing the search or filters to find another monitor."}
              </p>
              {meta.total === 0 && (
                <Button
                  onClick={openCreate}
                  className="!mt-5 !cursor-pointer !bg-violet-700 hover:!bg-violet-800"
                >
                  Create a monitor
                </Button>
              )}
            </div>
          ) : (
            <div className="mt-5 space-y-3">
              {items.map((monitor) => (
                (() => {
                  const displayedStatus: MonitorStatus = maintenanceMonitorIds.has(monitor._id) ? "maintenance" : monitor.status;
                  return (
                <article
                  key={monitor._id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 transition hover:border-violet-200 hover:shadow-sm sm:p-5"
                >
                  <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                    <button
                      type="button"
                      className="min-w-0 flex-1 text-left"
                      onClick={() => navigate(`/dashboard/monitors/${encodeURIComponent(monitor._id)}`)}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="max-w-full truncate text-base font-semibold text-slate-900">
                          {monitor.name}
                        </h3>
                        <Badge color={statusColor[displayedStatus]} variant="soft" radius="full">
                          {displayedStatus === "maintenance" ? "◷ Maintenance" : displayedStatus}
                        </Badge>
                        <Badge color="gray" variant="outline">{monitor.method}</Badge>
                        {monitor.ssl?.enabled && sslIndicatorLabel(monitor.ssl.status) && <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-950" title={`SSL certificate ${monitor.ssl.status}`}><span aria-hidden="true">⚠</span><span>{sslIndicatorLabel(monitor.ssl.status)}</span></span>}
                      </div>
                      <p className="mt-1.5 truncate text-sm text-slate-500">{monitor.url}</p>
                      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-500">
                        <span>{formatInterval(monitor.intervalSec)}</span>
                        <span>
                          {monitor.lastResponseMs === undefined
                            ? "No response time yet"
                            : `${monitor.lastResponseMs} ms`}
                        </span>
                        <span title={formatAbsoluteTime(monitor.lastCheckedAt)}>
                          Last check: {formatRelativeTime(monitor.lastCheckedAt)}
                        </span>
                      </div>
                      {monitor.tags.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {monitor.tags.map((tag) => (
                            <span
                              key={tag}
                              className="rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-600"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </button>
                    <div className="flex flex-wrap gap-2 lg:justify-end">
                      <Button
                        variant="soft"
                        color="gray"
                        onClick={() => navigate(`/dashboard/monitors/${encodeURIComponent(monitor._id)}`)}
                        className="!cursor-pointer"
                      >
                        Results
                      </Button>
                      <Button
                        variant="soft"
                        color="violet"
                        onClick={() => void openEdit(monitor)}
                        disabled={loadingEditor || workingMonitorId === monitor._id}
                        className="!cursor-pointer"
                      >
                        Edit
                      </Button>
                      <Button
                        variant="soft"
                        color={monitor.isPaused ? "green" : "amber"}
                        onClick={() => void changeMonitorState(monitor)}
                        disabled={workingMonitorId === monitor._id}
                        className="!cursor-pointer"
                      >
                        {workingMonitorId === monitor._id
                          ? "Working..."
                          : monitor.isPaused
                            ? "Resume"
                            : "Pause"}
                      </Button>
                      <Button
                        variant="soft"
                        color="red"
                        onClick={() => setDeleteTarget(monitor)}
                        disabled={workingMonitorId === monitor._id}
                        className="!cursor-pointer"
                      >
                        Delete
                      </Button>
                    </div>
                  </div>
                </article>
                  );
                })()
              ))}
            </div>
          )}

          {!loading && totalPages > 1 && (
            <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-5">
              <p className="text-sm text-slate-500">
                Page {meta.page} of {totalPages}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="soft"
                  color="gray"
                  disabled={meta.page <= 1}
                  onClick={() =>
                    updateFilters((current) => ({ ...current, page: current.page - 1 }))
                  }
                  className="!cursor-pointer"
                >
                  Previous
                </Button>
                <Button
                  variant="soft"
                  color="gray"
                  disabled={meta.page >= totalPages}
                  onClick={() =>
                    updateFilters((current) => ({ ...current, page: current.page + 1 }))
                  }
                  className="!cursor-pointer"
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </div>
      </section>

      <Dialog.Root
        open={editorOpen}
        onOpenChange={(open) => {
          if (!open) {
            setEditorOpen(false);
            setEditingMonitor(undefined);
            setPendingChannelAssignment(null);
            setAssignmentError("");
          }
        }}
      >
        <Dialog.Content maxWidth="720px">
          <Dialog.Title>{editingMonitor ? "Edit monitor" : "Create a monitor"}</Dialog.Title>
          <Dialog.Description size="2" mb="4" color="gray">
            Configure the endpoint, schedule, expected response, and request options.
          </Dialog.Description>
          {pendingChannelAssignment && (
            <Callout.Root color="amber" className="mb-4">
              <Callout.Text>
                The monitor has been saved, but its alert channels were not attached.
                {assignmentError && <span className="mt-1 block">{assignmentError}</span>}
                <Button
                  type="button"
                  onClick={() => void retryChannelAssignment()}
                  disabled={workingMonitorId === pendingChannelAssignment.monitorId}
                  className="!mt-2 !min-h-11 !cursor-pointer !bg-amber-800 hover:!bg-amber-900"
                >
                  {workingMonitorId === pendingChannelAssignment.monitorId ? "Retrying…" : "Retry channel assignment"}
                </Button>
              </Callout.Text>
            </Callout.Root>
          )}
          <MonitorForm
            key={editingMonitor?._id ?? "new-monitor"}
            monitor={editingMonitor}
            saveBlocked={pendingChannelAssignment !== null}
            onCancel={() => {
              setEditorOpen(false);
              setEditingMonitor(undefined);
              setPendingChannelAssignment(null);
              setAssignmentError("");
            }}
            onSubmit={saveMonitor}
          />
        </Dialog.Content>
      </Dialog.Root>

      <AlertDialog.Root
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteTarget(null);
            setDeleteError("");
          }
        }}
      >
        <AlertDialog.Content maxWidth="450px">
          <AlertDialog.Title>Delete monitor?</AlertDialog.Title>
          <AlertDialog.Description size="2">
            This will permanently delete{" "}
            <strong>{deleteTarget?.name}</strong> and remove its scheduled check.
          </AlertDialog.Description>
          {deleteError && (
            <Callout.Root color="red" className="mt-4">
              <Callout.Text>{deleteError}</Callout.Text>
            </Callout.Root>
          )}
          <div className="mt-5 flex justify-end gap-3">
            <AlertDialog.Cancel>
              <Button variant="soft" color="gray" className="!cursor-pointer">
                Cancel
              </Button>
            </AlertDialog.Cancel>
            <Button
              color="red"
              onClick={() => void deleteMonitor()}
              disabled={!deleteTarget || workingMonitorId === deleteTarget._id}
              className="!cursor-pointer"
            >
              {deleteTarget && workingMonitorId === deleteTarget._id
                ? "Deleting..."
                : "Delete monitor"}
            </Button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Root>
    </main>
  );
}

function SummaryCard({
  label,
  value,
  accent = "violet",
}: {
  label: string;
  value: string;
  accent?: "violet" | "green" | "amber";
}) {
  const accentClass = {
    violet: "bg-violet-50 text-violet-700",
    green: "bg-emerald-50 text-emerald-700",
    amber: "bg-amber-50 text-amber-700",
  }[accent];

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-sm font-medium text-slate-500">{label}</p>
      <p className={`mt-3 inline-flex max-w-full truncate rounded-lg px-2.5 py-1.5 text-sm font-semibold ${accentClass}`}>
        {value}
      </p>
    </div>
  );
}
