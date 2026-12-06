import { useState, type MouseEvent } from "react";
import { AlertDialog, Button, Callout } from "@radix-ui/themes";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/useAuth";
import { ApiError } from "../lib/apiClient";
import { statusPagesApi, type StatusPageListItem } from "../lib/statusPagesApi";
import { useStatusPages } from "../hooks/useStatusPages";
import { WorkspaceNavigation } from "../components/workspace-navigation";

function messageFrom(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Unable to reach the server. Check your connection and try again.";
}

export function StatusPagesHeader({
  onNavigate,
  onBeforeSignOut,
}: {
  onNavigate?: (path: string) => void;
  onBeforeSignOut?: () => boolean;
}) {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);

  const handleSignOut = async () => {
    if (onBeforeSignOut && !onBeforeSignOut()) return;
    setSigningOut(true);
    try {
      await signOut();
      navigate("/", { replace: true });
    } catch {
      navigate("/login", { replace: true });
    } finally {
      setSigningOut(false);
    }
  };

  const handleNavigate = (event: MouseEvent<HTMLAnchorElement>, path: string) => {
    if (!onNavigate) return;
    event.preventDefault();
    onNavigate(path);
  };

  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-8">
        <Link
          to="/dashboard"
          onClick={(event) => handleNavigate(event, "/dashboard")}
          className="flex min-h-11 items-center gap-2 rounded text-lg font-bold tracking-tight text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-700 text-sm text-white">
            P
          </span>
          Pulse<span className="-ml-2 text-violet-700">Check</span>
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <WorkspaceNavigation onNavigate={onNavigate} />
          <Button
            variant="soft"
            color="gray"
            onClick={() => void handleSignOut()}
            disabled={signingOut}
            className="!min-h-11 !cursor-pointer"
          >
            {signingOut ? "Signing out..." : "Sign out"}
          </Button>
        </div>
      </div>
    </header>
  );
}

function StatusPageCard({
  page,
  onCopy,
  onDelete,
}: {
  page: StatusPageListItem;
  onCopy: (slug: string) => void;
  onDelete: (page: StatusPageListItem) => void;
}) {
  const publicUrl = `${window.location.origin}/status/${page.slug}`;
  return (
    <article className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex min-w-0 flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="max-w-full break-words text-lg font-semibold text-slate-950">
              {page.title}
            </h2>
            <span
              className={`inline-flex min-h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold ${
                page.isPublic
                  ? "bg-emerald-50 text-emerald-800"
                  : "bg-slate-100 text-slate-700"
              }`}
            >
              <span aria-hidden="true">{page.isPublic ? "◉" : "▣"}</span>
              {page.isPublic ? "Public" : "Private"}
            </span>
          </div>
          <p
            className="mt-2 break-all text-sm text-slate-600"
            title={publicUrl}
          >
            {publicUrl}
          </p>
          <p className="mt-2 text-sm text-slate-500">
            {page.componentsCount}{" "}
            {page.componentsCount === 1 ? "component" : "components"} ·{" "}
            {page.showUptimeDays}-day uptime history
          </p>
        </div>
        <span
          className="h-5 w-5 shrink-0 rounded-full border border-slate-200"
          style={{ backgroundColor: page.brandColor }}
          aria-label={`Brand color ${page.brandColor}`}
          title={page.brandColor}
        />
      </div>
      <div className="mt-5 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
        <Link
          to={`/status-pages/${encodeURIComponent(page.id)}/edit`}
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
        >
          Edit
        </Link>
        {page.isPublic && (
          <a
            href={publicUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            Open public page
          </a>
        )}
        <button
          type="button"
          onClick={() => onCopy(page.slug)}
          className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
        >
          Copy link
        </button>
        <button
          type="button"
          onClick={() => onDelete(page)}
          className="inline-flex min-h-11 items-center justify-center rounded-lg border border-red-300 bg-white px-4 text-sm font-semibold text-red-800 hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700"
        >
          Delete
        </button>
      </div>
    </article>
  );
}

export function StatusPagesPage() {
  const { items, loading, error, refresh } = useStatusPages();
  const location = useLocation();
  const [notice, setNotice] = useState(
    typeof location.state === "object" &&
      location.state !== null &&
      "notice" in location.state &&
      typeof location.state.notice === "string"
      ? location.state.notice
      : "",
  );
  const [deleteTarget, setDeleteTarget] = useState<StatusPageListItem | null>(
    null,
  );
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const limitReached = items.length >= 3;

  const copyLink = async (slug: string) => {
    const url = `${window.location.origin}/status/${slug}`;
    try {
      await navigator.clipboard.writeText(url);
      setNotice("Public link copied to clipboard.");
    } catch {
      setNotice("Could not copy the link. You can copy it from the page URL.");
    }
  };

  const deletePage = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    setDeleteError("");
    try {
      await statusPagesApi.remove(deleteTarget.id);
      setNotice(`${deleteTarget.title} was deleted.`);
      setDeleteTarget(null);
      refresh();
    } catch (deleteFailure: unknown) {
      if (deleteFailure instanceof ApiError && deleteFailure.status === 404) {
        setNotice("This status page was already deleted.");
        setDeleteTarget(null);
        refresh();
      } else {
        setDeleteError(messageFrom(deleteFailure));
      }
    } finally {
      setDeleting(false);
    }
  };

  return (
    <main className="min-h-screen overflow-x-hidden bg-slate-50">
      <StatusPagesHeader />
      <section className="mx-auto max-w-5xl px-4 py-7 sm:px-8 sm:py-10">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-violet-700">SHARE YOUR UPTIME</p>
            <h1 className="mt-2 break-words text-3xl font-semibold tracking-tight text-slate-950">
              Status pages
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
              Publish a clear, customer-facing view of your service health.
            </p>
          </div>
          <div className="flex flex-col items-start gap-1">
            <Link
              to={limitReached ? "/status-pages" : "/status-pages/new"}
              aria-disabled={limitReached}
              onClick={(event) => {
                if (limitReached) event.preventDefault();
              }}
              className={`inline-flex min-h-11 items-center justify-center rounded-lg px-5 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
                limitReached
                  ? "cursor-not-allowed bg-slate-300 text-slate-700"
                  : "bg-blue-700 text-white hover:bg-blue-800"
              }`}
            >
              Create status page
            </Link>
            {limitReached && (
              <p className="max-w-xs text-xs text-slate-600">
                You can create up to 3 status pages. Delete one to create another.
              </p>
            )}
          </div>
        </div>

        {notice && (
          <p
            className="mt-5 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-950"
            role="status"
          >
            {notice}
          </p>
        )}
        {error && (
          <Callout.Root color="red" className="mt-5">
            <Callout.Text>{error}</Callout.Text>
            <Button
              variant="soft"
              color="red"
              onClick={refresh}
              className="!mt-2 !min-h-11 !cursor-pointer"
            >
              Retry
            </Button>
          </Callout.Root>
        )}

        <div className="mt-7 space-y-4">
          {loading && items.length === 0 ? (
            <div className="space-y-4" aria-label="Loading status pages">
              {Array.from({ length: 2 }, (_, index) => (
                <div
                  key={index}
                  className="h-40 animate-pulse rounded-2xl border border-slate-200 bg-white"
                />
              ))}
            </div>
          ) : items.length === 0 && !error ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-xl text-blue-800">
                ◫
              </div>
              <h2 className="mt-4 text-lg font-semibold text-slate-950">
                Create a status page to share your uptime with customers
              </h2>
              <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-slate-600">
                Select the monitors customers care about and publish an easy-to-read service health page.
              </p>
              <Link
                to="/status-pages/new"
                className="mt-5 inline-flex min-h-11 items-center justify-center rounded-lg bg-blue-700 px-5 text-sm font-semibold text-white hover:bg-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                Create your first status page
              </Link>
            </div>
          ) : (
            items.map((page) => (
              <StatusPageCard
                key={page.id}
                page={page}
                onCopy={(slug) => void copyLink(slug)}
                onDelete={setDeleteTarget}
              />
            ))
          )}
        </div>
      </section>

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
          <AlertDialog.Title>Delete status page?</AlertDialog.Title>
          <AlertDialog.Description size="2">
            This will permanently delete{" "}
            <strong>{deleteTarget?.title}</strong>. Its public URL will stop working.
          </AlertDialog.Description>
          {deleteError && (
            <Callout.Root color="red" className="mt-4">
              <Callout.Text>{deleteError}</Callout.Text>
            </Callout.Root>
          )}
          <div className="mt-5 flex justify-end gap-3">
            <AlertDialog.Cancel>
              <Button variant="soft" color="gray" className="!min-h-11 !cursor-pointer">
                Cancel
              </Button>
            </AlertDialog.Cancel>
            <Button
              color="red"
              onClick={() => void deletePage()}
              disabled={!deleteTarget || deleting}
              className="!min-h-11 !cursor-pointer"
            >
              {deleting ? "Deleting..." : "Delete page"}
            </Button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Root>
    </main>
  );
}
