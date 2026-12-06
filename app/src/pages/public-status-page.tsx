import { useEffect } from "react";
import { Link, useParams } from "react-router-dom";
import { usePublicStatus } from "../hooks/usePublicStatus";
import { formatRelativeTime } from "../lib/statusPageHelpers";
import { StatusPageView } from "../components/status-page-view";

function PublicLoadingState() {
  return (
    <main className="min-h-screen bg-white">
      <div className="mx-auto max-w-[760px] px-4 py-10 sm:px-7 sm:py-14" aria-label="Loading public status">
        <div className="mx-auto h-10 w-64 max-w-full animate-pulse rounded bg-slate-200" />
        <div className="mx-auto mt-4 h-5 w-96 max-w-full animate-pulse rounded bg-slate-100" />
        <div className="mt-8 h-16 animate-pulse rounded-xl bg-slate-100" />
        <div className="mt-8 space-y-4">
          <div className="h-44 animate-pulse rounded-xl border border-slate-200 bg-slate-50" />
          <div className="h-44 animate-pulse rounded-xl border border-slate-200 bg-slate-50" />
        </div>
      </div>
    </main>
  );
}

function PublicMessage({
  title,
  message,
  notFound = false,
  onRetry,
}: {
  title: string;
  message: string;
  notFound?: boolean;
  onRetry?: () => void;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-white px-4 py-12">
      <section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-sm sm:p-9">
        <div
          className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-slate-300 text-xl font-bold text-slate-700"
          aria-hidden="true"
        >
          {notFound ? "?" : "…"}
        </div>
        <h1 className="mt-5 break-words text-2xl font-semibold text-slate-950">
          {title}
        </h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">{message}</p>
        {notFound && (
          <Link
            to="/"
            className="mt-6 inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            Go to PulseCheck
          </Link>
        )}
        {!notFound && onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="mt-6 inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            Try again
          </button>
        )}
      </section>
    </main>
  );
}

export function PublicStatusPage() {
  const { slug = "" } = useParams();
  const status = usePublicStatus(slug);

  useEffect(() => {
    const previousTitle = document.title;
    if (status.notFound) {
      document.title = "Status page not found";
      return () => {
        document.title = previousTitle;
      };
    }
    if (!status.payload) return;

    const descriptionElement =
      document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const previousDescription = descriptionElement?.content;
    document.title = `${status.payload.page.title} Status`;

    const meta =
      descriptionElement ??
      (status.payload.page.description ? document.createElement("meta") : null);
    if (meta && !descriptionElement) {
      meta.name = "description";
      document.head.append(meta);
    }
    if (meta && status.payload.page.description) {
      meta.content = status.payload.page.description;
    } else if (descriptionElement) {
      descriptionElement.remove();
    }

    return () => {
      document.title = previousTitle;
      if (descriptionElement) {
        descriptionElement.content = previousDescription ?? "";
        if (!descriptionElement.isConnected) document.head.append(descriptionElement);
      } else if (meta) {
        meta.remove();
      }
    };
  }, [status.notFound, status.payload]);

  if (status.notFound) {
    return (
      <PublicMessage
        title="Status page not found"
        message="This status page does not exist or is not publicly available."
        notFound
      />
    );
  }
  if (!status.payload && status.loading) return <PublicLoadingState />;
  if (!status.payload) {
    return (
      <PublicMessage
        title="Status temporarily unavailable"
        message="Status temporarily unavailable, try again shortly."
        onRetry={status.refresh}
      />
    );
  }

  return (
    <div className="min-h-screen bg-white">
      <div className="mx-auto flex min-h-12 max-w-[760px] items-center justify-between gap-3 px-4 pt-3 sm:px-7">
        <p className="text-xs text-slate-600" aria-live="polite">
          {status.updatedAt
            ? `Updated ${formatRelativeTime(status.updatedAt)}`
            : "Status page"}
        </p>
        <button
          type="button"
          onClick={status.refresh}
          disabled={status.loading}
          className="inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:cursor-wait disabled:opacity-60"
        >
          {status.loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>
      {status.loading && (
        <div
          className="mx-auto mt-1 h-1 max-w-[760px] overflow-hidden rounded bg-slate-100"
          aria-label="Refreshing status data"
        >
          <div className="h-full w-1/3 bg-blue-600" />
        </div>
      )}
      {status.error && (
        <p
          className="mx-auto mt-2 max-w-[760px] px-4 text-xs text-amber-900 sm:px-7"
          role="status"
        >
          Could not refresh. The information below may be out of date.
        </p>
      )}
      <StatusPageView payload={status.payload} />
    </div>
  );
}
