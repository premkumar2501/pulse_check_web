import type { MouseEvent } from "react";
import { Link } from "react-router-dom";
import { useIncidentSummary } from "../hooks/useIncidents";

const linkClass =
  "inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-slate-700 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700";

export function WorkspaceNavigation({
  onNavigate,
}: {
  onNavigate?: (path: string) => void;
}) {
  const { data } = useIncidentSummary();
  const count = data?.open ?? 0;
  const intercept = (event: MouseEvent<HTMLAnchorElement>, path: string) => {
    if (!onNavigate) return;
    event.preventDefault();
    onNavigate(path);
  };
  return (
    <nav aria-label="Workspace" className="flex flex-wrap items-center gap-1">
      <Link
        to="/dashboard"
        onClick={(event) => intercept(event, "/dashboard")}
        className={linkClass}
      >
        Monitors
      </Link>
      <Link
        to="/incidents"
        onClick={(event) => intercept(event, "/incidents")}
        className={linkClass}
        aria-label={count > 0 ? `Incidents, ${count} open incidents` : "Incidents"}
      >
        Incidents
        {count > 0 && (
          <span
            aria-hidden="true"
            className="inline-flex min-w-5 items-center justify-center rounded-full bg-red-100 px-1.5 py-0.5 text-xs font-bold text-red-900"
          >
            {count > 99 ? "99+" : count}
          </span>
        )}
      </Link>
      <Link
        to="/maintenance"
        onClick={(event) => intercept(event, "/maintenance")}
        className={linkClass}
      >
        Maintenance
      </Link>
      <Link to="/ssl" onClick={(event) => intercept(event, "/ssl")} className={linkClass}>
        Certificates
      </Link>
      <Link
        to="/settings/alerts"
        onClick={(event) => intercept(event, "/settings/alerts")}
        className={linkClass}
      >
        Alert channels
      </Link>
      <Link
        to="/status-pages"
        onClick={(event) => intercept(event, "/status-pages")}
        className={linkClass}
      >
        Status pages
      </Link>
    </nav>
  );
}
