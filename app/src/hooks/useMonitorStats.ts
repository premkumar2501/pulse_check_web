import { useCallback, useEffect, useRef, useState } from "react";
import {
  checkResultsApi,
  type MonitorStats,
  type StatsRange,
} from "../lib/checkResultsApi";

interface MonitorStatsState {
  data: MonitorStats | null;
  error: string;
  loading: boolean;
  updatedAt: Date | null;
  refresh: () => void;
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Unable to load monitor statistics.";
}

export function useMonitorStats(
  monitorId: string,
  range: StatsRange,
): MonitorStatsState {
  const [data, setData] = useState<MonitorStats | null>(null);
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
        const result = await checkResultsApi.stats(monitorId, range);
        if (active) {
          setData(result);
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
  }, [monitorId, range, refreshVersion]);

  return { data, error, loading, updatedAt, refresh };
}
