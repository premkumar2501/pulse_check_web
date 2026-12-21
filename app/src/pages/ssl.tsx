import { useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { WorkspaceNavigation } from "../components/workspace-navigation";
import { ExpiringCertificatesTable } from "../components/ssl-monitoring";
import { useExpiringCertificates } from "../hooks/useSsl";

const dayOptions = [7, 14, 30, 60, 90] as const;
const pageSize = 10;

function parsePositivePage(value: string | null): number {
  const page = Number(value);
  return Number.isInteger(page) && page > 0 ? page : 1;
}

export function SslPage() {
  const [params, setParams] = useSearchParams();
  const rawDays = Number(params.get("days") ?? 30);
  const days = dayOptions.includes(rawDays as (typeof dayOptions)[number]) ? rawDays : 30;
  const page = parsePositivePage(params.get("page"));
  const certificates = useExpiringCertificates(days, page, pageSize);
  useEffect(() => {
    if (rawDays !== days || params.get("page") !== String(page)) {
      setParams((current) => {
        current.set("days", String(days));
        current.set("page", String(page));
        return current;
      }, { replace: true });
    }
  }, [days, page, params, rawDays, setParams]);
  const changeDays = (next: number) => {
    setParams({ days: String(next), page: "1" });
  };
  const changePage = (next: number) => {
    setParams({ days: String(days), page: String(next) });
  };

  return (
    <main className="min-h-screen overflow-x-hidden bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-8">
          <Link to="/dashboard" className="flex min-h-11 items-center gap-2 rounded text-lg font-bold tracking-tight text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-700 text-sm text-white">P</span>Pulse<span className="-ml-2 text-violet-700">Check</span></Link>
          <WorkspaceNavigation />
        </div>
      </header>
      <section className="mx-auto max-w-7xl px-4 py-7 sm:px-8 sm:py-10">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div><p className="text-sm font-semibold text-blue-800">CERTIFICATES</p><h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-950">Expiring SSL certificates</h1><p className="mt-2 text-sm text-slate-600">Review certificates that expire within your selected window.</p></div>
          <label className="block min-w-40 space-y-1.5 text-sm font-medium text-slate-900"><span>Days</span><select value={days} onChange={(event) => changeDays(Number(event.target.value))} className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-100">{dayOptions.map((option) => <option key={option} value={option}>{option} days</option>)}</select></label>
        </div>
        <div className="mt-6 space-y-4">
          <ExpiringCertificatesTable items={certificates.data?.items ?? []} loading={certificates.loading} error={certificates.error} onRetry={certificates.refresh} days={days} page={page} totalPages={certificates.data?.meta.totalPages ?? 0} onPageChange={changePage} />
          {certificates.error && certificates.data && <p role="alert" className="text-sm text-red-900">Could not refresh the certificate list. Existing results are still shown. <button type="button" onClick={certificates.refresh} className="min-h-11 font-semibold underline">Retry</button></p>}
        </div>
      </section>
    </main>
  );
}
