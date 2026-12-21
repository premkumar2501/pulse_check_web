import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { MaintenanceWindow, MaintenanceWindowStatus } from "../lib/maintenanceWindowsApi";
import { formatCountdown, formatWindowDuration } from "../lib/maintenanceWindowHelpers";

const badgeStyles: Record<MaintenanceWindowStatus, string> = {
  upcoming: "border-blue-200 bg-blue-50 text-blue-900",
  active: "border-indigo-200 bg-indigo-50 text-indigo-900",
  completed: "border-slate-300 bg-slate-100 text-slate-800",
};
const badgeLabels: Record<MaintenanceWindowStatus, { icon: string; label: string }> = {
  upcoming: { icon: "◷", label: "Upcoming" },
  active: { icon: "Ⅱ", label: "Active" },
  completed: { icon: "✓", label: "Completed" },
};

export function MaintenanceStatusBadge({ status }: { status: MaintenanceWindowStatus }) {
  const item = badgeLabels[status];
  return <span className={`inline-flex min-h-8 items-center gap-2 rounded-full border px-3 text-sm font-semibold ${badgeStyles[status]}`}>
    <span aria-hidden="true">{item.icon}</span>{item.label}
  </span>;
}

export function CountdownText({ endsAt, onExpire }: { endsAt: string; onExpire?: () => void }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const remaining = new Date(endsAt).getTime() - now;
  useEffect(() => {
    if (remaining <= 0) onExpire?.();
  }, [remaining, onExpire]);
  return <span aria-live="polite">{formatCountdown(endsAt, now)}</span>;
}

export function MaintenanceBanner({ window, onExpire }: { window: MaintenanceWindow; onExpire?: () => void }) {
  return <section className="mt-5 rounded-xl border border-indigo-300 bg-indigo-50 p-4 text-indigo-950" role="status">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><p className="font-semibold"><span aria-hidden="true">Ⅱ </span>Under maintenance until {new Date(window.endsAt).toLocaleString()}.</p>
        <p className="mt-1 text-sm"><CountdownText endsAt={window.endsAt} onExpire={onExpire} /></p>
        <p className="mt-1 text-sm">Checks and alerts are paused.</p></div>
      <Link className="inline-flex min-h-11 items-center rounded-lg border border-indigo-300 bg-white px-4 text-sm font-semibold text-indigo-900 hover:bg-indigo-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700" to={`/maintenance/${encodeURIComponent(window._id)}`}>View window</Link>
    </div>
  </section>;
}

function WindowDate({ value }: { value: string }) {
  const date = new Date(value);
  return <time dateTime={date.toISOString()} title={`UTC: ${date.toISOString()}`}>{date.toLocaleString()}</time>;
}

export function MaintenanceTable({ windows, onEnd, onDelete, onExpire }: {
  windows: MaintenanceWindow[];
  onEnd: (window: MaintenanceWindow) => void;
  onDelete: (window: MaintenanceWindow) => void;
  onExpire: () => void;
}) {
  const renderActions = (item: MaintenanceWindow) => <div className="flex flex-wrap gap-2"><Link className="inline-flex min-h-11 items-center rounded-md px-3 text-sm font-semibold text-blue-800 underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600" to={`/maintenance/${encodeURIComponent(item._id)}`}>View{item.status !== "completed" ? " / Edit" : ""}</Link>{item.status === "active" && <button type="button" className="min-h-11 rounded-md px-3 text-sm font-semibold text-indigo-900 underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-700" onClick={() => onEnd(item)}>End now</button>}<button type="button" className="min-h-11 rounded-md px-3 text-sm font-semibold text-red-800 underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-700" onClick={() => onDelete(item)}>Delete</button></div>;
  const row = (item: MaintenanceWindow) => {
    const shown = item.monitors.slice(0, 2);
    const extra = item.monitors.length - shown.length;
    return <>
      <td className="px-4 py-3"><MaintenanceStatusBadge status={item.status} /></td>
      <td className="max-w-56 px-4 py-3"><Link title={item.title} className="block truncate font-semibold text-slate-900 underline decoration-transparent hover:decoration-current focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-600" to={`/maintenance/${encodeURIComponent(item._id)}`}>{item.title}</Link></td>
      <td className="max-w-64 px-4 py-3"><span title={item.monitors.map((monitor) => monitor.name).join(", ")} className="block truncate">{shown.map((monitor) => monitor.name).join(", ")}{extra > 0 ? ` +${extra} more` : ""}</span></td>
      <td className="whitespace-nowrap px-4 py-3 text-sm text-slate-700"><WindowDate value={item.startsAt} /></td>
      <td className="whitespace-nowrap px-4 py-3 text-sm text-slate-700">{item.status === "active" ? <CountdownText endsAt={item.endsAt} onExpire={onExpire} /> : <WindowDate value={item.endsAt} />}</td>
      <td className="whitespace-nowrap px-4 py-3 text-sm text-slate-700">{formatWindowDuration(item.startsAt, item.endsAt)}</td>
      <td className="px-4 py-3 text-sm">{item.suppressAlerts ? <span className="font-medium text-slate-700" title="Alerts are muted during this window"><span aria-hidden="true">◉ </span>Alerts muted</span> : <span className="text-slate-500">—</span>}</td>
      <td className="px-4 py-3">{renderActions(item)}</td>
    </>;
  };
  return <>
    <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white md:block">
      <table className="w-full min-w-[1100px] border-collapse text-left"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-600"><tr>{["Status", "Title", "Monitors", "Starts", "Ends", "Duration", "Alerts", "Actions"].map((label) => <th key={label} scope="col" className="px-4 py-3">{label}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{windows.map((item) => <tr key={item._id} className="align-top">{row(item)}</tr>)}</tbody></table>
    </div>
    <div className="space-y-3 md:hidden">{windows.map((item) => <article key={item._id} className="min-w-0 rounded-xl border border-slate-200 bg-white p-4"><div className="flex flex-wrap items-center justify-between gap-2"><MaintenanceStatusBadge status={item.status} /><span className="text-xs font-medium text-slate-600">{item.suppressAlerts ? "◉ Alerts muted" : "Alerts enabled"}</span></div><Link to={`/maintenance/${encodeURIComponent(item._id)}`} title={item.title} className="mt-3 block truncate text-lg font-semibold text-slate-950 underline">{item.title}</Link><p className="mt-2 truncate text-sm text-slate-700" title={item.monitors.map((monitor) => monitor.name).join(", ")}>{item.monitors.slice(0, 2).map((monitor) => monitor.name).join(", ")}{item.monitors.length > 2 ? ` +${item.monitors.length - 2} more` : ""}</p><dl className="mt-3 grid grid-cols-2 gap-3 text-sm"><div><dt className="text-slate-500">Starts</dt><dd><WindowDate value={item.startsAt} /></dd></div><div><dt className="text-slate-500">Ends</dt><dd>{item.status === "active" ? <CountdownText endsAt={item.endsAt} onExpire={onExpire} /> : <WindowDate value={item.endsAt} />}</dd></div><div><dt className="text-slate-500">Duration</dt><dd>{formatWindowDuration(item.startsAt, item.endsAt)}</dd></div></dl><div className="mt-3">{renderActions(item)}</div></article>)}</div>
  </>;
}
