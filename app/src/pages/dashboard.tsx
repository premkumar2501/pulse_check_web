import { useEffect, useState } from "react";
import { AlertDialog, Button, Callout, Dialog } from "@radix-ui/themes";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { MonitorForm } from "../components/monitor-form";
import { WorkspaceNavigation } from "../components/workspace-navigation";
import { useAuth } from "../context/useAuth";
import { ApiError } from "../lib/apiClient";
import { alertChannelsApi } from "../lib/alertChannelsApi";
import { useMaintenanceWindows } from "../hooks/useMaintenanceWindows";
import { useIncidentSummary } from "../hooks/useIncidents";
import { useSslSummary } from "../hooks/useSsl";
import {
  useMonitorSummary,
  useMonitorsList,
  useSparklines,
} from "../hooks/useMonitorOverview";
import {
  AttentionStrip,
  FilterBar,
  LastUpdated,
  MonitorsTable,
  SummaryCards,
} from "../components/monitor-overview";
import {
  monitorApi,
  type Monitor,
  type MonitorWriteInput,
} from "../lib/monitorApi";
import { CertificatesWidget } from "../components/ssl-monitoring";

function errorMessage(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : "Unable to reach the server. Check your connection and try again.";
}

export function Dashboard() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const monitorList = useMonitorsList();
  const { filters, updateFilters } = monitorList;
  const items = monitorList.data?.items ?? [];
  const meta = monitorList.data?.meta ?? {
    page: filters.page,
    limit: filters.limit,
    total: 0,
    totalPages: 0,
  };
  const monitorSummary = useMonitorSummary();
  const incidentSummary = useIncidentSummary(30_000);
  const sslSummary = useSslSummary(30_000);
  const filterKey = JSON.stringify(filters);
  const sparklines = useSparklines(
    items.map((monitor) => monitor._id),
    filterKey,
    monitorList.loadedFilterKey === filterKey,
  );
  const refreshMonitorList = monitorList.refresh;
  const refreshMonitorSummary = monitorSummary.refresh;
  const refreshSparklines = sparklines.refresh;
  const [refreshing, setRefreshing] = useState(false);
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
  const maintenance = useMaintenanceWindows({
    page: 1,
    limit: 50,
    status: "active",
  });
  const upcomingMaintenance = useMaintenanceWindows({
    page: 1,
    limit: 50,
    status: "upcoming",
  });
  const refreshMaintenance = maintenance.refresh;
  const maintenanceMonitorIds = new Set(
    maintenance.items.flatMap((item) =>
      item.monitors.map((monitor) => monitor._id),
    ),
  );

  const reloadMonitors = () => {
    refreshMonitorList();
    refreshMonitorSummary();
    refreshSparklines();
  };

  useEffect(() => {
    const editId = searchParams.get("edit");
    if (!editId) return;
    let active = true;
    monitorApi
      .get(editId)
      .then((monitor) => {
        if (!active) return;
        setEditingMonitor(monitor);
        setEditorOpen(true);
      })
      .catch((loadError: unknown) => {
        if (active) setError(errorMessage(loadError));
      });
    setSearchParams(
      (current) => {
        current.delete("edit");
        return current;
      },
      { replace: true },
    );
    return () => {
      active = false;
    };
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    const refresh = () => {
      refreshMonitorList();
      refreshMonitorSummary();
      refreshSparklines();
    };
    document.addEventListener("pulse-monitors-changed", refresh);
    return () =>
      document.removeEventListener("pulse-monitors-changed", refresh);
  }, [refreshMonitorList, refreshMonitorSummary, refreshSparklines]);

  useEffect(() => {
    const nextStart = upcomingMaintenance.items
      .map((item) => new Date(item.startsAt).getTime())
      .filter((start) => start > Date.now())
      .sort((left, right) => left - right)[0];
    if (nextStart === undefined) return;
    const timer = window.setTimeout(
      () => {
        if (document.visibilityState === "visible") refreshMaintenance();
      },
      Math.max(0, nextStart - Date.now() + 25),
    );
    return () => window.clearTimeout(timer);
  }, [refreshMaintenance, upcomingMaintenance.items]);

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
    setNotice(
      isNew
        ? "Monitor created and alert channels attached."
        : "Monitor updated.",
    );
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

  return (
    <main className="min-h-screen bg-[#f7f8fc]">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-8">
          <Link
            to="/"
            className="flex items-center gap-2 text-lg font-bold tracking-tight text-slate-900"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-700 text-sm text-white">
              P
            </span>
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
              Monitors
            </h1>
            <p className="mt-2 text-slate-600">
              Monitor API health, recent response trends, and account activity.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <LastUpdated
              updatedAt={monitorSummary.updatedAt}
              refreshing={
                refreshing || monitorSummary.fetching || monitorList.fetching
              }
              onRefresh={() => {
                setRefreshing(true);
                reloadMonitors();
                incidentSummary.refresh();
                sslSummary.refresh();
                window.setTimeout(() => setRefreshing(false), 800);
              }}
            />
            <Button
              onClick={openCreate}
              className="!h-11 !cursor-pointer !bg-violet-700 !px-5 hover:!bg-violet-800"
            >
              <span className="mr-1 text-lg leading-none">+</span> New monitor
            </Button>
          </div>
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
        {monitorSummary.error && (
          <div
            role="alert"
            className="mt-5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900"
          >
            Could not load monitor summary.{" "}
            <button
              type="button"
              className="min-h-11 font-semibold underline"
              onClick={monitorSummary.refresh}
            >
              Retry
            </button>
          </div>
        )}
        <div className="mt-6">
          <SummaryCards
            summary={monitorSummary.data}
            loading={monitorSummary.loading}
            filters={filters}
            onStatus={(status) =>
              updateFilters((current) => ({ ...current, status, page: 1 }))
            }
            onClearStatus={() =>
              updateFilters((current) => ({ ...current, status: "", page: 1 }))
            }
          />
        </div>
        <AttentionStrip
          summary={monitorSummary.data}
          incidents={incidentSummary.data}
          ssl={sslSummary.data}
          onStatus={(status) =>
            updateFilters((current) => ({ ...current, status, page: 1 }))
          }
        />
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
            <p className="text-slate-600">Email verification</p>
            <p className="mt-1 font-semibold text-slate-950">
              {user?.isEmailVerified ? "Verified" : "Not verified"}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
            <p className="text-slate-600">Account</p>
            <p
              className="mt-1 truncate font-semibold text-slate-950"
              title={user?.email}
            >
              {user?.email ?? "—"}
            </p>
          </div>
        </div>
        <CertificatesWidget summary={sslSummary} />
        <section
          className="mt-8 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6"
          aria-labelledby="monitor-list-title"
        >
          <div className="mb-5">
            <h2
              id="monitor-list-title"
              className="text-lg font-semibold text-slate-950"
            >
              Monitors
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Search, filter, and review recent check activity.
            </p>
          </div>
          <FilterBar
            key={`${filters.search}|${filters.tag}`}
            filters={filters}
            updateFilters={updateFilters}
            onClear={() =>
              updateFilters(() => ({
                page: 1,
                limit: 10,
                search: "",
                status: "",
                tag: "",
                sortBy: "createdAt",
                order: "desc",
              }))
            }
          />
          <div className="mt-5">
            <MonitorsTable
              items={items}
              total={meta.total}
              filters={filters}
              loading={monitorList.loading}
              error={monitorList.error}
              onRetry={monitorList.refresh}
              sparklines={sparklines.data}
              sparkLoading={sparklines.loading}
              sparkError={sparklines.error}
              onSparkRetry={sparklines.refresh}
              onClearFilters={() =>
                updateFilters(() => ({
                  page: 1,
                  limit: 10,
                  search: "",
                  status: "",
                  tag: "",
                  sortBy: "createdAt",
                  order: "desc",
                }))
              }
              onCreate={openCreate}
              onPageChange={(page) =>
                updateFilters((current) => ({ ...current, page }))
              }
              onEdit={(monitor) => void openEdit(monitor)}
              onToggle={(monitor) => void changeMonitorState(monitor)}
              onDelete={(monitor) => setDeleteTarget(monitor)}
              workingMonitorId={workingMonitorId}
              disabledActions={loadingEditor}
              displayedStatus={(monitor) =>
                maintenanceMonitorIds.has(monitor._id)
                  ? "maintenance"
                  : monitor.status
              }
            />
          </div>
        </section>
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
          <Dialog.Title>
            {editingMonitor ? "Edit monitor" : "Create a monitor"}
          </Dialog.Title>
          <Dialog.Description size="2" mb="4" color="gray">
            Configure the endpoint, schedule, expected response, and request
            options.
          </Dialog.Description>
          {pendingChannelAssignment && (
            <Callout.Root color="amber" className="mb-4">
              <Callout.Text>
                The monitor has been saved, but its alert channels were not
                attached.
                {assignmentError && (
                  <span className="mt-1 block">{assignmentError}</span>
                )}
                <Button
                  type="button"
                  onClick={() => void retryChannelAssignment()}
                  disabled={
                    workingMonitorId === pendingChannelAssignment.monitorId
                  }
                  className="!mt-2 !min-h-11 !cursor-pointer !bg-amber-800 hover:!bg-amber-900"
                >
                  {workingMonitorId === pendingChannelAssignment.monitorId
                    ? "Retrying…"
                    : "Retry channel assignment"}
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
            This will permanently delete <strong>{deleteTarget?.name}</strong>{" "}
            and remove its scheduled check.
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
