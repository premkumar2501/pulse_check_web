import { useEffect, useState, type FormEvent } from "react";
import {
  AlertDialog,
  Badge,
  Button,
  Callout,
  Dialog,
  Text,
} from "@radix-ui/themes";
import { Link, useNavigate } from "react-router-dom";
import { MonitorForm } from "../components/monitor-form";
import { useAuth } from "../context/useAuth";
import { ApiError } from "../lib/apiClient";
import {
  monitorApi,
  type Monitor,
  type MonitorFilters,
  type MonitorStatus,
  type MonitorWriteInput,
} from "../lib/monitorApi";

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
};

function errorMessage(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : "Unable to reach the server. Check your connection and try again.";
}

function formatDate(value?: string): string {
  if (!value) return "Not checked yet";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not checked yet" : date.toLocaleString();
}

function formatInterval(seconds: number): string {
  if (seconds % 3600 === 0) return `Every ${seconds / 3600} hours`;
  if (seconds % 60 === 0) return `Every ${seconds / 60} min`;
  return `Every ${seconds} sec`;
}

export function Dashboard() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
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
  const [loadingEditor, setLoadingEditor] = useState(false);
  const [detailMonitor, setDetailMonitor] = useState<Monitor | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Monitor | null>(null);
  const [deleteError, setDeleteError] = useState("");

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
    setEditorOpen(true);
    setError("");
  };

  const openEdit = async (monitor: Monitor) => {
    setError("");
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

  const openDetails = async (monitor: Monitor) => {
    setDetailMonitor(null);
    setLoadingDetails(true);
    setError("");
    try {
      setDetailMonitor(await monitorApi.get(monitor._id));
    } catch (loadError) {
      setError(errorMessage(loadError));
    } finally {
      setLoadingDetails(false);
    }
  };

  const saveMonitor = async (input: MonitorWriteInput) => {
    if (editingMonitor) {
      await monitorApi.update(editingMonitor._id, input);
      setNotice("Monitor updated.");
    } else {
      await monitorApi.create(input);
      setNotice("Monitor created and added to your workspace.");
      updateFilters((current) => ({ ...current, page: 1 }));
    }
    setEditorOpen(false);
    setEditingMonitor(undefined);
    if (editingMonitor) reloadMonitors();
    else setRefreshVersion((version) => version + 1);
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
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4 sm:px-8">
          <Link to="/" className="flex items-center gap-2 text-lg font-bold tracking-tight text-slate-900">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-700 text-sm text-white">P</span>
            Pulse<span className="-ml-2 text-violet-700">Check</span>
          </Link>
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
          <SummaryCard
            label="Email verification"
            value={user?.isEmailVerified ? "Verified" : "Not verified"}
            accent={user?.isEmailVerified ? "green" : "amber"}
          />
          <SummaryCard label="Account" value={user?.email ?? "—"} />
        </div>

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
                <article
                  key={monitor._id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 transition hover:border-violet-200 hover:shadow-sm sm:p-5"
                >
                  <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                    <button
                      type="button"
                      className="min-w-0 flex-1 text-left"
                      onClick={() => void openDetails(monitor)}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="max-w-full truncate text-base font-semibold text-slate-900">
                          {monitor.name}
                        </h3>
                        <Badge color={statusColor[monitor.status]} variant="soft" radius="full">
                          {monitor.status}
                        </Badge>
                        <Badge color="gray" variant="outline">{monitor.method}</Badge>
                      </div>
                      <p className="mt-1.5 truncate text-sm text-slate-500">{monitor.url}</p>
                      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-500">
                        <span>{formatInterval(monitor.intervalSec)}</span>
                        <span>
                          {monitor.lastResponseMs === undefined
                            ? "No response time yet"
                            : `${monitor.lastResponseMs} ms`}
                        </span>
                        <span>Last check: {formatDate(monitor.lastCheckedAt)}</span>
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
                        onClick={() => void openDetails(monitor)}
                        disabled={loadingDetails}
                        className="!cursor-pointer"
                      >
                        Details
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
          }
        }}
      >
        <Dialog.Content maxWidth="720px">
          <Dialog.Title>{editingMonitor ? "Edit monitor" : "Create a monitor"}</Dialog.Title>
          <Dialog.Description size="2" mb="4" color="gray">
            Configure the endpoint, schedule, expected response, and request options.
          </Dialog.Description>
          <MonitorForm
            key={editingMonitor?._id ?? "new-monitor"}
            monitor={editingMonitor}
            onCancel={() => {
              setEditorOpen(false);
              setEditingMonitor(undefined);
            }}
            onSubmit={saveMonitor}
          />
        </Dialog.Content>
      </Dialog.Root>

      <Dialog.Root
        open={detailMonitor !== null || loadingDetails}
        onOpenChange={(open) => {
          if (!open) setDetailMonitor(null);
        }}
      >
        <Dialog.Content maxWidth="640px">
          <Dialog.Title>{detailMonitor?.name ?? "Monitor details"}</Dialog.Title>
          <Dialog.Description size="2" mb="4" color="gray">
            Configuration and latest check information.
          </Dialog.Description>
          {loadingDetails ? (
            <p className="py-6 text-sm text-slate-500">Loading monitor details...</p>
          ) : detailMonitor ? (
            <div className="max-h-[65vh] space-y-5 overflow-y-auto pr-1">
              <div className="flex flex-wrap gap-2">
                <Badge color={statusColor[detailMonitor.status]} variant="soft">
                  {detailMonitor.status}
                </Badge>
                <Badge color="gray" variant="outline">{detailMonitor.method}</Badge>
                <Badge color="gray" variant="outline">
                  {formatInterval(detailMonitor.intervalSec)}
                </Badge>
              </div>
              <DetailField label="URL" value={detailMonitor.url} />
              <div className="grid gap-4 sm:grid-cols-2">
                <DetailField label="Timeout" value={`${detailMonitor.timeoutMs} ms`} />
                <DetailField
                  label="Expected status"
                  value={detailMonitor.expectedStatus.join(", ")}
                />
                <DetailField
                  label="Last checked"
                  value={formatDate(detailMonitor.lastCheckedAt)}
                />
                <DetailField
                  label="Last response"
                  value={
                    detailMonitor.lastResponseMs === undefined
                      ? "—"
                      : `${detailMonitor.lastResponseMs} ms`
                  }
                />
              </div>
              {detailMonitor.tags.length > 0 && (
                <DetailField label="Tags" value={detailMonitor.tags.join(", ")} />
              )}
              <ConfigBlock title="Headers" value={detailMonitor.headers} />
              {detailMonitor.body !== undefined && (
                <ConfigBlock title="Request body" value={detailMonitor.body} />
              )}
              <ConfigBlock title="Assertions" value={detailMonitor.assertions} />
              {detailMonitor.alertChannels.length > 0 && (
                <DetailField
                  label="Alert channels"
                  value={detailMonitor.alertChannels.join(", ")}
                />
              )}
            </div>
          ) : null}
          <div className="mt-6 flex justify-end">
            <Dialog.Close>
              <Button variant="soft" color="gray" className="!cursor-pointer">
                Close
              </Button>
            </Dialog.Close>
          </div>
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

function DetailField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{label}</p>
      <p className="mt-1 break-all text-sm text-slate-800">{value}</p>
    </div>
  );
}

function ConfigBlock({ title, value }: { title: string; value: unknown }) {
  const content =
    typeof value === "string" ? value : JSON.stringify(value, null, 2);

  return (
    <div>
      <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-400">
        {title}
      </p>
      <pre className="max-h-48 overflow-auto rounded-xl bg-slate-950 p-4 text-xs leading-5 text-slate-100">
        {content || "—"}
      </pre>
    </div>
  );
}
