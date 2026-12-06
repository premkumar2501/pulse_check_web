import { useMemo, useState } from "react";
import {
  AlertDialog,
  Button,
  Callout,
  Dialog,
} from "@radix-ui/themes";
import { Link } from "react-router-dom";
import {
  ChannelCard,
  ChannelForm,
  ChannelLogsTable,
} from "../components/alert-channels";
import { WorkspaceNavigation } from "../components/workspace-navigation";
import {
  useAlertChannelMutations,
  useAlertChannels,
  useChannelLogs,
  useMonitorNames,
  useTestChannel,
} from "../hooks/useAlertChannels";
import {
  type AlertChannel,
  type CreateAlertChannelInput,
  type UpdateAlertChannelInput,
} from "../lib/alertChannelsApi";

const noChannels: AlertChannel[] = [];

export function AlertChannelsPage() {
  const [page, setPage] = useState(1);
  const { data, loading, error, refresh } = useAlertChannels(page, 10);
  const channelPage = data;
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<AlertChannel | undefined>();
  const [createdPrompt, setCreatedPrompt] = useState<AlertChannel | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AlertChannel | null>(null);
  const [logsTarget, setLogsTarget] = useState<AlertChannel | null>(null);
  const [logsPage, setLogsPage] = useState(1);
  const [workingId, setWorkingId] = useState("");
  const [testMessages, setTestMessages] = useState<
    Record<string, { text: string; tone: "success" | "error" }>
  >({});
  const [overrides, setOverrides] = useState<Record<string, AlertChannel>>({});
  const [notice, setNotice] = useState("");
  const [actionError, setActionError] = useState("");
  const testChannel = useTestChannel();
  const channelMutations = useAlertChannelMutations();
  const logs = useChannelLogs(logsTarget?._id ?? "", logsPage, 10);
  const monitorNames = useMonitorNames(logsTarget !== null);
  const items = channelPage?.items ?? noChannels;
  const totalPages = channelPage?.meta.totalPages ?? 0;
  const total = channelPage?.meta.total ?? 0;
  const hasLimit = total >= 10;

  const visibleItems = useMemo(
    () => items.map((channel) => overrides[channel._id] ?? channel),
    [items, overrides],
  );

  const openCreate = () => {
    setEditing(undefined);
    setNotice("");
    setActionError("");
    setEditorOpen(true);
  };

  const createChannel = async (input: CreateAlertChannelInput) => {
    const channel = await channelMutations.create(input);
    setEditorOpen(false);
    setCreatedPrompt(channel);
    setNotice("Alert channel created.");
    setPage(1);
    refresh();
  };

  const updateChannel = async (
    id: string,
    input: UpdateAlertChannelInput,
  ) => {
    await channelMutations.update(id, input);
    setEditorOpen(false);
    setEditing(undefined);
    setNotice("Alert channel updated.");
    refresh();
  };

  const toggleChannel = async (channel: AlertChannel, isActive: boolean) => {
    setWorkingId(channel._id);
    setActionError("");
    setOverrides((current) => ({
      ...current,
      [channel._id]: { ...channel, isActive },
    }));
    try {
      await channelMutations.update(channel._id, { isActive });
      setOverrides((current) => {
        const next = { ...current };
        delete next[channel._id];
        return next;
      });
      refresh();
    } catch (toggleError: unknown) {
      setOverrides((current) => {
        const next = { ...current };
        delete next[channel._id];
        return next;
      });
      setActionError(
        toggleError instanceof Error
          ? toggleError.message
          : "Could not update this channel.",
      );
    } finally {
      setWorkingId("");
    }
  };

  const runTest = async (channel: AlertChannel) => {
    setTestMessages((current) => {
      const next = { ...current };
      delete next[channel._id];
      return next;
    });
    try {
      await testChannel.test(channel._id);
      setTestMessages((current) => ({
        ...current,
        [channel._id]: { text: "Test message sent.", tone: "success" },
      }));
      setNotice("");
      refresh();
    } catch (testError: unknown) {
      const isRateLimited =
        typeof testError === "object" &&
        testError !== null &&
        "status" in testError &&
        testError.status === 429;
      setTestMessages((current) => ({
        ...current,
        [channel._id]: {
          text: isRateLimited
            ? "Too many tests. Try again in a minute."
            : testError instanceof Error
              ? testError.message
              : "Test delivery failed.",
          tone: "error",
        },
      }));
      if (!isRateLimited) refresh();
    }
  };

  const deleteChannel = async () => {
    if (!deleteTarget) return;
    setWorkingId(deleteTarget._id);
    setActionError("");
    try {
      await channelMutations.remove(deleteTarget._id);
      setNotice(`${deleteTarget.name} was deleted and removed from all monitors.`);
      setDeleteTarget(null);
      if (items.length === 1 && page > 1) setPage((current) => current - 1);
      else refresh();
    } catch (deleteError: unknown) {
      setActionError(
        deleteError instanceof Error
          ? deleteError.message
          : "Could not delete this channel.",
      );
    } finally {
      setWorkingId("");
    }
  };

  const selectedLogsPage = logs.data?.meta;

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
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-sm font-semibold text-blue-800">SETTINGS</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-950">Alert channels</h1>
            <p className="mt-2 text-sm text-slate-600">Manage destinations that receive monitor incident notifications.</p>
          </div>
          <Button
            onClick={openCreate}
            disabled={hasLimit}
            title={hasLimit ? "You can create up to 10 alert channels." : undefined}
            className="!min-h-11 !cursor-pointer !bg-blue-700 hover:!bg-blue-800"
          >
            + Add channel
          </Button>
        </div>
        {hasLimit && (
          <p className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
            You have reached the limit of 10 alert channels. Delete a channel before adding another.
          </p>
        )}
        {notice && (
          <p role="status" className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
            {notice}
          </p>
        )}
        {actionError && (
          <div role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
            <p>{actionError}</p>
            <button type="button" onClick={refresh} className="mt-2 min-h-11 font-semibold underline">Refresh and retry</button>
          </div>
        )}

        <div className="mt-6 space-y-4">
          {error && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900">
              <p>{error}</p>
              <button type="button" onClick={refresh} className="mt-2 min-h-11 font-semibold underline">Retry</button>
            </div>
          )}
          {loading && items.length === 0 ? (
            <div aria-label="Loading alert channels" className="space-y-3">
              {Array.from({ length: 3 }, (_, index) => (
                <div key={index} className="h-48 animate-pulse rounded-xl bg-white" />
              ))}
            </div>
          ) : visibleItems.length === 0 && !error ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
              <h2 className="text-lg font-semibold text-slate-950">No alert channels yet.</h2>
              <p className="mt-2 text-sm text-slate-600">Add one to get notified when a monitor goes down.</p>
              <button type="button" onClick={openCreate} className="mt-5 min-h-11 rounded-lg bg-blue-700 px-5 text-sm font-semibold text-white hover:bg-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">
                Add an alert channel
              </button>
            </div>
          ) : (
            visibleItems.map((channel) => (
              <ChannelCard
                key={channel._id}
                channel={channel}
                toggling={workingId === channel._id}
                testing={testChannel.testingId === channel._id}
                cooldownSeconds={testChannel.cooldownFor()}
                testMessage={testMessages[channel._id] ?? null}
                onToggle={(isActive) => void toggleChannel(channel, isActive)}
                onTest={() => void runTest(channel)}
                onEdit={() => {
                  setEditing(channel);
                  setEditorOpen(true);
                  setActionError("");
                }}
                onLogs={() => {
                  setLogsTarget(channel);
                  setLogsPage(1);
                }}
                onDelete={() => {
                  setDeleteTarget(channel);
                  setActionError("");
                }}
              />
            ))
          )}
        </div>

        {!loading && totalPages > 1 && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-600">Page {page} of {totalPages} · {total} channels</p>
            <div className="flex gap-2">
              <button type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)} className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 disabled:opacity-50">Previous</button>
              <button type="button" disabled={page >= totalPages} onClick={() => setPage((current) => current + 1)} className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 disabled:opacity-50">Next</button>
            </div>
          </div>
        )}
      </section>

      <Dialog.Root
        open={editorOpen}
        onOpenChange={(open) => {
          setEditorOpen(open);
          if (!open) setEditing(undefined);
        }}
      >
        <Dialog.Content className="!max-h-[90vh] !overflow-y-auto" maxWidth="560px">
          <Dialog.Title>{editing ? "Edit alert channel" : "Create alert channel"}</Dialog.Title>
          <Dialog.Description size="2" mb="4" color="gray">
            {editing ? "Masked destinations stay unchanged unless you choose Replace." : "Choose where incident notifications should be sent."}
          </Dialog.Description>
          <ChannelForm
            key={editing?._id ?? "new-channel"}
            channel={editing}
            onCancel={() => {
              setEditorOpen(false);
              setEditing(undefined);
            }}
            onCreate={createChannel}
            onUpdate={updateChannel}
          />
        </Dialog.Content>
      </Dialog.Root>

      <AlertDialog.Root
        open={createdPrompt !== null}
        onOpenChange={(open) => {
          if (!open) setCreatedPrompt(null);
        }}
      >
        <AlertDialog.Content maxWidth="450px">
          <AlertDialog.Title>Channel created</AlertDialog.Title>
          <AlertDialog.Description size="2">
            Would you like to send a test notification to {createdPrompt?.name} now?
          </AlertDialog.Description>
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <AlertDialog.Cancel>
              <Button variant="soft" color="gray" className="!min-h-11 !cursor-pointer">Not now</Button>
            </AlertDialog.Cancel>
            <Button
              disabled={!createdPrompt || testChannel.testingId === createdPrompt._id}
              onClick={() => {
                if (!createdPrompt) return;
                const target = createdPrompt;
                setCreatedPrompt(null);
                void runTest(target);
              }}
              className="!min-h-11 !cursor-pointer !bg-blue-700 hover:!bg-blue-800"
            >
              Send a test now
            </Button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Root>

      <AlertDialog.Root
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <AlertDialog.Content maxWidth="460px">
          <AlertDialog.Title>Delete alert channel?</AlertDialog.Title>
          <AlertDialog.Description size="2">
            Deleting <strong>{deleteTarget?.name}</strong> also removes it from all monitors. Those monitors will no longer send alerts through this channel.
          </AlertDialog.Description>
          {actionError && <Callout.Root color="red" className="mt-4"><Callout.Text>{actionError}</Callout.Text></Callout.Root>}
          <div className="mt-5 flex justify-end gap-2">
            <AlertDialog.Cancel>
              <Button variant="soft" color="gray" className="!min-h-11 !cursor-pointer">Cancel</Button>
            </AlertDialog.Cancel>
            <Button
              color="red"
              onClick={() => void deleteChannel()}
              disabled={!deleteTarget || workingId === deleteTarget._id}
              className="!min-h-11 !cursor-pointer"
            >
              {deleteTarget && workingId === deleteTarget._id ? "Deleting…" : "Delete channel"}
            </Button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Root>

      <Dialog.Root
        open={logsTarget !== null}
        onOpenChange={(open) => {
          if (!open) setLogsTarget(null);
        }}
      >
        <Dialog.Content className="!max-h-[90vh] !overflow-y-auto" maxWidth="900px">
          <Dialog.Title>Alert logs{logsTarget ? ` · ${logsTarget.name}` : ""}</Dialog.Title>
          <Dialog.Description size="2" mb="4" color="gray">
            Recent delivery attempts for this channel.
          </Dialog.Description>
          <ChannelLogsTable
            items={logs.data?.items ?? []}
            loading={logs.loading}
            error={logs.error}
            monitorNames={monitorNames.names}
            onRetry={logs.refresh}
          />
          {monitorNames.error && (
            <p role="alert" className="mt-3 text-sm text-red-800">
              Monitor names could not be loaded. <button type="button" onClick={monitorNames.refresh} className="min-h-11 font-semibold underline">Retry</button>
            </p>
          )}
          {selectedLogsPage && selectedLogsPage.totalPages > 1 && (
            <div className="mt-4 flex items-center justify-between">
              <p className="text-sm text-slate-600">Page {selectedLogsPage.page} of {selectedLogsPage.totalPages}</p>
              <div className="flex gap-2">
                <button type="button" disabled={logsPage <= 1} onClick={() => setLogsPage((current) => current - 1)} className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-semibold disabled:opacity-50">Previous</button>
                <button type="button" disabled={logsPage >= selectedLogsPage.totalPages} onClick={() => setLogsPage((current) => current + 1)} className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-semibold disabled:opacity-50">Next</button>
              </div>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Root>
    </main>
  );
}
