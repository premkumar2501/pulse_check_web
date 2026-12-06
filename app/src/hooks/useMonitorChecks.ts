import { useCallback, useEffect, useRef, useState } from "react";
import {
  checkResultsApi,
  type CheckResult,
  type CheckResultsPage,
} from "../lib/checkResultsApi";

interface MonitorChecksState {
  items: CheckResult[];
  meta: CheckResultsPage;
  error: string;
  loading: boolean;
  updatedAt: Date | null;
  refresh: () => void;
}

const emptyPage: CheckResultsPage = {
  page: 1,
  limit: 10,
  total: 0,
  totalPages: 0,
};

function getErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Unable to load recent checks.";
}

export function useMonitorChecks(
  monitorId: string,
  page: number,
  failedOnly: boolean,
): MonitorChecksState {
  const [items, setItems] = useState<CheckResult[]>([]);
  const [meta, setMeta] = useState<CheckResultsPage>(emptyPage);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const hasData = useRef(false);
  const refresh = useCallback(() => setRefreshVersion((version) => version + 1), []);

  useEffect(() => {
    let active = true;
    let requestInFlight = false;
    const load = async () => {
      if (
        document.visibilityState === "hidden" ||
        requestInFlight
      ) return;
      requestInFlight = true;
      setError("");
      if (!hasData.current) setLoading(true);
      try {
        const result = await checkResultsApi.list(monitorId, {
          page,
          limit: 10,
          ...(failedOnly ? { success: false } : {}),
        });
        if (active) {
          setItems(result.items);
          setMeta(result.meta);
          hasData.current = true;
          setUpdatedAt(new Date());
        }
      } catch (loadError: unknown) {
        if (active) setError(getErrorMessage(loadError));
      } finally {
        requestInFlight = false;
        if (active) setLoading(false);
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 15_000);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [failedOnly, monitorId, page, refreshVersion]);

  return { items, meta, error, loading, updatedAt, refresh };
}
