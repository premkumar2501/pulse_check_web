import { Link } from "react-router-dom";
import type { useSslSummary } from "../hooks/useSsl";
import {
  certificateLifetimePercent,
  formatDaysLeft,
  sslBadgeView,
  authorizationErrorMessage,
  sslErrorMessage,
} from "../lib/sslHelpers";
import type { SslCertificateSummary, SslInfo } from "../lib/sslApi";
import type { Monitor, SslStatus } from "../lib/monitorApi";
import {
  formatAbsoluteTime,
  formatRelativeTime,
} from "../lib/monitorFormatters";

const toneClasses = {
  success: "border-emerald-300 bg-emerald-50 text-emerald-900",
  warning: "border-amber-400 bg-amber-50 text-amber-950",
  danger: "border-red-300 bg-red-50 text-red-900",
  neutral: "border-slate-300 bg-slate-100 text-slate-800",
} as const;

export function SslStatusBadge({
  status,
  daysRemaining,
}: {
  status: SslStatus | "disabled";
  daysRemaining?: number | null;
}) {
  const view = sslBadgeView(status, daysRemaining);
  return (
    <span
      className={`inline-flex min-h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold ${toneClasses[view.tone]}`}
    >
      <span aria-hidden="true" className="font-bold">
        {view.icon}
      </span>
      {view.label}
    </span>
  );
}

export function SslToggleField({
  checked,
  disabled,
  onChange,
  error,
}: {
  checked: boolean;
  disabled: boolean;
  onChange: (value: boolean) => void;
  error?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
      <label
        className={`flex min-h-11 items-center gap-3 text-sm font-semibold text-slate-900 ${disabled ? "cursor-not-allowed" : "cursor-pointer"}`}
      >
        <input
          type="checkbox"
          className="h-5 w-5 accent-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          checked={checked}
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
          aria-describedby={
            disabled ? "ssl-toggle-help ssl-toggle-reason" : "ssl-toggle-help"
          }
          aria-invalid={Boolean(error)}
        />
        Monitor SSL certificate expiry
      </label>
      <p id="ssl-toggle-help" className="mt-1 text-sm text-slate-700">
        Checks the HTTPS certificate once a day and warns you before it expires.
      </p>
      {disabled && (
        <p
          id="ssl-toggle-reason"
          className="mt-1 text-sm font-medium text-slate-700"
        >
          Requires an https:// URL
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm font-semibold text-red-900">
          {error}
        </p>
      )}
    </div>
  );
}

export function SslWarnDaysField({
  value,
  onChange,
  error,
}: {
  value: number[];
  onChange: (next: number[]) => void;
  error?: string;
}) {
  return (
    <fieldset
      className="mt-4 rounded-xl border border-slate-200 p-4"
      aria-describedby={error ? "ssl-warn-error" : undefined}
    >
      <legend className="px-1 text-sm font-semibold text-slate-900">
        Warn me when the certificate has this many days left
      </legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {[30, 14, 7, 3, 1].map((day) => (
          <label
            key={day}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900"
          >
            <input
              type="checkbox"
              className="h-4 w-4 accent-blue-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              checked={value.includes(day)}
              onChange={(event) =>
                onChange(
                  event.target.checked
                    ? [...value, day].sort((a, b) => b - a)
                    : value.filter((item) => item !== day),
                )
              }
            />
            {day} days
          </label>
        ))}
      </div>
      {error && (
        <p
          id="ssl-warn-error"
          role="alert"
          className="mt-2 text-sm font-semibold text-red-900"
        >
          {error}
        </p>
      )}
    </fieldset>
  );
}

export function DaysRemaining({ value }: { value?: number | null }) {
  return (
    <p className="text-2xl font-bold tracking-tight text-slate-950">
      {formatDaysLeft(value)}
    </p>
  );
}

export function CertificateLifetimeBar({
  validFrom,
  validTo,
}: {
  validFrom?: string | null;
  validTo?: string | null;
}) {
  const percent = certificateLifetimePercent(validFrom, validTo);
  if (percent === null)
    return (
      <p className="mt-2 text-xs text-slate-600">
        Certificate lifetime is unknown.
      </p>
    );
  return (
    <div className="mt-3">
      <div
        className="h-2.5 overflow-hidden rounded-full bg-slate-200"
        role="progressbar"
        aria-label={`Certificate lifetime remaining: ${percent}%`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <div
          className="h-full rounded-full bg-blue-700 motion-reduce:transition-none"
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className="mt-1 text-xs text-slate-600">
        {percent}% of certificate lifetime remains
      </p>
    </div>
  );
}

function CertificateFact({
  label,
  value,
  title,
}: {
  label: string;
  value?: string | null;
  title?: string;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-slate-600">{label}</dt>
      <dd
        className="mt-1 truncate text-sm text-slate-900"
        title={title ?? value ?? "Unknown"}
      >
        {value || "Unknown"}
      </dd>
    </div>
  );
}

function certificateDate(value?: string | null): {
  local: string;
  utc: string;
} {
  if (!value || !Number.isFinite(Date.parse(value)))
    return { local: "Unknown", utc: "Unknown" };
  return {
    local: new Date(value).toLocaleString(),
    utc: `UTC: ${new Date(value).toISOString()}`,
  };
}

export function SslCertificateCard({
  monitor,
  info,
  loading,
  error,
  onRetry,
  onCheck,
  checking,
  cooldown,
  checkError,
  checkMessage,
  onTurnOn,
  checksPaused = false,
}: {
  monitor: Monitor;
  info: SslInfo | null;
  loading: boolean;
  error: string;
  onRetry: () => void;
  onCheck: () => void;
  checking: boolean;
  cooldown: number;
  checkError: string;
  checkMessage: string;
  onTurnOn: () => void;
  checksPaused?: boolean;
}) {
  const isPaused =
    checksPaused || monitor.isPaused || monitor.status === "maintenance";
  const enabled = info?.enabled ?? monitor.ssl?.enabled ?? false;
  const warnDays = monitor.sslWarnDays ?? [30, 14, 7, 3, 1];
  if (loading && !info && enabled)
    return (
      <section
        id="ssl-certificate"
        aria-label="Loading SSL certificate"
        className="mt-5 h-64 animate-pulse rounded-xl border border-slate-200 bg-white p-5 motion-reduce:animate-none"
      >
        <div className="h-5 w-44 rounded bg-slate-200" />
        <div className="mt-7 h-10 w-56 rounded bg-slate-100" />
      </section>
    );
  return (
    <section
      id="ssl-certificate"
      className="mt-5 min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-950">
            SSL certificate
          </h2>
          {isPaused && (
            <p className="mt-1 text-sm text-amber-900">Checks are paused.</p>
          )}
        </div>
        {enabled && info?.enabled && info.status !== "unknown" && (
          <SslStatusBadge
            status={info.status}
            daysRemaining={info.daysRemaining}
          />
        )}
      </div>
      {error && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900"
        >
          <p>{error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="mt-1 min-h-11 font-semibold underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-800"
          >
            Retry
          </button>
        </div>
      )}
      {!enabled ? (
        <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
          <p className="text-sm font-medium text-slate-800">
            SSL monitoring is off for this monitor.
          </p>
          {/^https:\/\//i.test(monitor.url.trim()) ? (
            <button
              type="button"
              onClick={onTurnOn}
              className="mt-3 min-h-11 rounded-lg bg-blue-700 px-4 text-sm font-semibold text-white hover:bg-blue-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              Turn on
            </button>
          ) : (
            <p className="mt-2 text-sm text-slate-700">
              Requires an https:// URL
            </p>
          )}
          <button
            type="button"
            disabled
            title="SSL monitoring is off"
            className="mt-2 inline-flex min-h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-semibold text-slate-600 opacity-60"
          >
            Check now
          </button>
        </div>
      ) : info?.enabled ? (
        <>
          {info.status === "unknown" ? (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <SslStatusBadge status="unknown" />
              <p className="text-sm text-slate-700">
                Waiting for the first check. This usually takes a minute.
              </p>
            </div>
          ) : (
            <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(12rem,0.7fr)_minmax(0,1.3fr)]">
              <div>
                <DaysRemaining value={info.daysRemaining} />
                <CertificateLifetimeBar
                  validFrom={info.validFrom}
                  validTo={info.validTo}
                />
              </div>
              <dl className="grid min-w-0 gap-x-5 gap-y-4 sm:grid-cols-2">
                <CertificateFact
                  label="Expires on"
                  value={certificateDate(info.validTo).local}
                  title={certificateDate(info.validTo).utc}
                />
                <CertificateFact
                  label="Issued on"
                  value={certificateDate(info.validFrom).local}
                  title={certificateDate(info.validFrom).utc}
                />
                <CertificateFact label="Issuer" value={info.issuer} />
                <CertificateFact
                  label="Subject (domain)"
                  value={info.subject}
                />
                <CertificateFact
                  label="Last checked"
                  value={formatRelativeTime(info.lastCheckedAt ?? undefined)}
                  title={formatAbsoluteTime(info.lastCheckedAt ?? undefined)}
                />
              </dl>
            </div>
          )}
          {info.status === "invalid" && (
            <p className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-950">
              {authorizationErrorMessage(info.authorizationError)}
              {info.authorizationError && (
                <span
                  role="img"
                  aria-label={`Certificate error code ${info.authorizationError}`}
                  className="ml-1 cursor-help"
                  title={info.authorizationError}
                >
                  ⓘ
                </span>
              )}
            </p>
          )}
          {info.status === "error" && (
            <p className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-950">
              {sslErrorMessage(info.lastError)}
            </p>
          )}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <p className="text-sm text-slate-700">
              Alerts at {warnDays.join(", ")} days.{" "}
              <Link
                to={`/dashboard?edit=${encodeURIComponent(monitor._id)}`}
                className="font-semibold text-blue-800 underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                Edit
              </Link>
            </p>
            <button
              type="button"
              onClick={onCheck}
              disabled={isPaused || checking || cooldown > 0}
              title={
                isPaused
                  ? "Checks are paused"
                  : !enabled
                    ? "SSL monitoring is off"
                    : undefined
              }
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-blue-700 px-4 text-sm font-semibold text-blue-800 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              {checking && (
                <span
                  aria-hidden="true"
                  className="h-4 w-4 animate-spin rounded-full border-2 border-blue-700 border-r-transparent motion-reduce:animate-none"
                />
              )}
              {cooldown > 0
                ? `Check again in ${cooldown}s`
                : checking
                  ? "Checking…"
                  : "Check now"}
            </button>
          </div>
          {checkError && (
            <p role="alert" className="mt-2 text-sm font-medium text-red-900">
              {checkError}
            </p>
          )}
          {checkMessage && (
            <p role="status" className="mt-2 text-sm text-slate-700">
              {checkMessage}
            </p>
          )}
        </>
      ) : !error && enabled ? (
        <p className="mt-4 text-sm text-slate-700">
          Loading certificate details…
        </p>
      ) : null}
    </section>
  );
}

export function SslBanner({ info }: { info: SslInfo | null }) {
  if (
    !info?.enabled ||
    !["expiring", "expired", "invalid"].includes(info.status)
  )
    return null;
  const text =
    info.status === "expiring"
      ? info.daysRemaining === 0
        ? "SSL certificate expires today"
        : info.daysRemaining === null ||
            info.daysRemaining === undefined ||
            !Number.isFinite(info.daysRemaining)
          ? "SSL certificate expiry date is unknown"
          : `SSL certificate expires in ${formatDaysLeft(info.daysRemaining).replace(" left", "")}`
      : info.status === "expired"
        ? "SSL certificate has expired"
        : "SSL certificate is not trusted";
  const danger = info.status === "expired" || info.status === "invalid";
  return (
    <div
      className={`mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 text-sm font-semibold ${danger ? "border-red-300 bg-red-50 text-red-950" : "border-amber-400 bg-amber-50 text-amber-950"}`}
      role="status"
    >
      <span>
        <span aria-hidden="true">⚠ </span>
        {text}
      </span>
      <a
        href="#ssl-certificate"
        className="inline-flex min-h-11 items-center underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-900"
      >
        View certificate
      </a>
    </div>
  );
}

export function CertificatesWidget({
  summary,
}: {
  summary: ReturnType<typeof useSslSummary>;
}) {
  const { data, error, loading, refresh } = summary;
  const countItems = data
    ? ([
        ["valid", "Valid", data.counts.valid, "success"],
        ["expiring", "Expiring soon", data.counts.expiring, "warning"],
        ["expired", "Expired", data.counts.expired, "danger"],
        ["invalid", "Invalid", data.counts.invalid, "danger"],
      ] as const)
    : [];
  return (
    <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-950">
            Certificates
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            SSL certificate expiry overview.
          </p>
        </div>
        <Link
          to="/ssl"
          className="inline-flex min-h-11 items-center font-semibold text-blue-800 underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
        >
          View all
        </Link>
      </div>
      {loading && !data ? (
        <div
          aria-label="Loading certificate summary"
          className="mt-4 grid gap-3 sm:grid-cols-4"
        >
          <div className="h-14 animate-pulse rounded-lg bg-slate-100 motion-reduce:animate-none" />
          <div className="h-14 animate-pulse rounded-lg bg-slate-100 motion-reduce:animate-none" />
          <div className="h-14 animate-pulse rounded-lg bg-slate-100 motion-reduce:animate-none" />
          <div className="h-14 animate-pulse rounded-lg bg-slate-100 motion-reduce:animate-none" />
        </div>
      ) : error && !data ? (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900"
        >
          <p>{error}</p>
          <button
            type="button"
            onClick={refresh}
            className="mt-1 min-h-11 font-semibold underline"
          >
            Retry
          </button>
        </div>
      ) : data && Object.values(data.counts).every((count) => count === 0) ? (
        <p className="mt-4 rounded-lg bg-slate-50 p-4 text-sm text-slate-700">
          Turn on SSL monitoring in a monitor&apos;s settings to track
          certificate expiry.
        </p>
      ) : data ? (
        <>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {countItems.map(([key, label, count, tone]) => (
              <Link
                key={key}
                to="/ssl"
                className={`flex min-h-14 items-center justify-between gap-2 rounded-lg border px-3 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${toneClasses[tone]}`}
              >
                <span>
                  {key === "valid" ? "✓" : key === "expiring" ? "!" : "×"}{" "}
                  {label}
                </span>
                <span>{count}</span>
              </Link>
            ))}
          </div>
          {data.counts.valid > 0 &&
          data.counts.expiring === 0 &&
          data.counts.expired === 0 &&
          data.counts.invalid === 0 &&
          data.counts.error === 0 &&
          data.counts.unknown === 0 ? (
            <p className="mt-4 text-sm font-medium text-emerald-900">
              All certificates are healthy.
            </p>
          ) : data.soonest.length > 0 ? (
            <div className="mt-5">
              <h3 className="text-sm font-semibold text-slate-900">
                Expiring soonest
              </h3>
              <ul className="mt-2 divide-y divide-slate-100">
                {data.soonest.slice(0, 5).map((item) => (
                  <li
                    key={item.monitorId}
                    className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-3"
                  >
                    <div className="min-w-0">
                      <Link
                        to={`/dashboard/monitors/${encodeURIComponent(item.monitorId)}`}
                        className="block max-w-full truncate text-sm font-semibold text-blue-800 underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                      >
                        {item.name}
                      </Link>
                      <p
                        className="max-w-full truncate text-xs text-slate-600"
                        title={item.hostname}
                      >
                        {item.hostname}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-slate-800">
                        {formatDaysLeft(item.daysRemaining)}
                      </span>
                      <SslStatusBadge
                        status={item.status}
                        daysRemaining={item.daysRemaining}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="mt-4 text-sm text-slate-700">
              No certificates are approaching expiry.
            </p>
          )}
        </>
      ) : null}
      {error && data && (
        <p role="alert" className="mt-3 text-sm text-red-900">
          Could not refresh certificate summary.{" "}
          <button
            type="button"
            onClick={refresh}
            className="min-h-11 font-semibold underline"
          >
            Retry
          </button>
        </p>
      )}
    </section>
  );
}

export function ExpiringCertificatesTable({
  items,
  loading,
  error,
  onRetry,
  days,
  page,
  totalPages,
  onPageChange,
}: {
  items: SslCertificateSummary[];
  loading: boolean;
  error: string;
  onRetry: () => void;
  days: number;
  page: number;
  totalPages: number;
  onPageChange: (nextPage: number) => void;
}) {
  if (loading && items.length === 0)
    return (
      <div aria-label="Loading expiring certificates" className="space-y-3">
        <div className="h-16 animate-pulse rounded-xl bg-white motion-reduce:animate-none" />
        <div className="h-16 animate-pulse rounded-xl bg-white motion-reduce:animate-none" />
        <div className="h-16 animate-pulse rounded-xl bg-white motion-reduce:animate-none" />
      </div>
    );
  if (error && items.length === 0)
    return (
      <div
        role="alert"
        className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
      >
        <p>{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="mt-2 min-h-11 font-semibold underline"
        >
          Retry
        </button>
      </div>
    );
  if (items.length === 0)
    return (
      <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
        <p className="font-semibold text-slate-900">
          No certificates expire in the next {days} days.
        </p>
        <p className="mt-1 text-sm text-slate-600">
          Checks and warning settings are managed from each monitor.
        </p>
      </div>
    );
  return (
    <>
      <div className="space-y-3 md:hidden">
        {items.map((item) => (
          <CertificateRow key={item.monitorId} item={item} />
        ))}
      </div>
      <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white md:block">
        <table className="w-full min-w-[680px] text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-600">
            <tr>
              <th scope="col" className="px-4 py-3">
                Monitor
              </th>
              <th scope="col" className="px-4 py-3">
                Hostname
              </th>
              <th scope="col" className="px-4 py-3">
                Status
              </th>
              <th scope="col" className="px-4 py-3">
                Expires on
              </th>
              <th scope="col" className="px-4 py-3">
                Days left
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((item) => (
              <tr key={item.monitorId}>
                <td className="px-4 py-1">
                  <Link
                    to={`/dashboard/monitors/${encodeURIComponent(item.monitorId)}`}
                    className="inline-flex min-h-11 items-center font-semibold text-blue-800 underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                  >
                    {item.name}
                  </Link>
                </td>
                <td
                  className="max-w-64 truncate px-4 py-3"
                  title={item.hostname}
                >
                  {item.hostname}
                </td>
                <td className="px-4 py-3">
                  <SslStatusBadge
                    status={item.status}
                    daysRemaining={item.daysRemaining}
                  />
                </td>
                <td
                  className="px-4 py-3"
                  title={certificateDate(item.validTo).utc}
                >
                  {certificateDate(item.validTo).local}
                </td>
                <td className="px-4 py-3 font-medium">
                  {formatDaysLeft(item.daysRemaining)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate-600">
            Page {page} of {totalPages}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
              className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-semibold disabled:opacity-50"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
              className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-semibold disabled:opacity-50"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </>
  );
}

function CertificateRow({ item }: { item: SslCertificateSummary }) {
  return (
    <article className="min-w-0 rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <Link
          to={`/dashboard/monitors/${encodeURIComponent(item.monitorId)}`}
          className="inline-flex min-h-11 min-w-0 max-w-full items-center truncate font-semibold text-blue-800 underline"
        >
          {item.name}
        </Link>
        <SslStatusBadge
          status={item.status}
          daysRemaining={item.daysRemaining}
        />
      </div>
      <p className="mt-2 truncate text-sm text-slate-700" title={item.hostname}>
        {item.hostname}
      </p>
      <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
        <div>
          <p className="text-xs text-slate-600">Expires on</p>
          <p title={certificateDate(item.validTo).utc}>
            {certificateDate(item.validTo).local}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-600">Days left</p>
          <p>{formatDaysLeft(item.daysRemaining)}</p>
        </div>
      </div>
    </article>
  );
}
