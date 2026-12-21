import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  checkResultsApi,
  type MonitorSummary,
  type SparklineMap,
} from "../lib/checkResultsApi";
import {
  monitorApi,
  type Monitor,
  type MonitorFilters,
  type MonitorPage,
} from "../lib/monitorApi";
import { filtersFromQuery } from "../lib/monitorOverviewHelpers";
import { usePageVisibility } from "./usePageVisibility";

function messageFrom(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

interface QueryState<T> {
  data: T | null;
  loading: boolean;
  fetching: boolean;
  error: string;
  updatedAt: Date | null;
  refresh: () => void;
}

export function useMonitorSummary(): QueryState<MonitorSummary> {
  const [data, setData] = useState<MonitorSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [version, setVersion] = useState(0);
  const hasData = useRef(false);
  const visible = usePageVisibility();
  const refresh = useCallback(() => setVersion((value) => value + 1), []);
  useEffect(() => {
    if (!visible) return;
    let active = true;
    let inFlight = false;
    const load = async () => {
      if (inFlight) return;
      inFlight = true;
      if (active) {
        setFetching(true);
        setError("");
        if (!hasData.current) setLoading(true);
      }
      try {
        const next = await checkResultsApi.monitorSummary();
        if (active) {
          setData(next);
          hasData.current = true;
          setUpdatedAt(new Date());
        }
      } catch (loadError: unknown) {
        if (active)
          setError(messageFrom(loadError, "Unable to load monitor summary."));
      } finally {
        inFlight = false;
        if (active) {
          setLoading(false);
          setFetching(false);
        }
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [version, visible]);
  return { data, loading, fetching, error, updatedAt, refresh };
}

export function useMonitorsList() {
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => filtersFromQuery(params), [params]);
  const filterKey = JSON.stringify(filters);
  const [data, setData] = useState<{
    items: Monitor[];
    meta: MonitorPage;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [loadedFilterKey, setLoadedFilterKey] = useState("");
  const [version, setVersion] = useState(0);
  const hasData = useRef(false);
  const visible = usePageVisibility();
  const refresh = useCallback(() => {
    setLoadedFilterKey("");
    setVersion((value) => value + 1);
  }, []);
  const updateFilters = useCallback(
    (update: (current: MonitorFilters) => MonitorFilters) => {
      setParams((currentParams) => {
        const current = filtersFromQuery(currentParams);
        const next = update(current);
        const nextParams = new URLSearchParams(currentParams);
        const values: Record<keyof MonitorFilters, string> = {
          page: String(next.page),
          limit: String(next.limit),
          search: next.search,
          status: next.status,
          tag: next.tag,
          sortBy: next.sortBy,
          order: next.order,
        };
        for (const [key, value] of Object.entries(values)) {
          if (
            value === "" ||
            (key === "page" && value === "1") ||
            (key === "limit" && value === "10") ||
            (key === "sortBy" && value === "createdAt") ||
            (key === "order" && value === "desc")
          )
            nextParams.delete(key);
          else nextParams.set(key, value);
        }
        return nextParams;
      });
    },
    [setParams],
  );

  useEffect(() => {
    if (!visible) return;
    let active = true;
    let inFlight = false;
    const load = async () => {
      if (inFlight) return;
      inFlight = true;
      if (active) {
        setFetching(true);
        setError("");
        if (!hasData.current) setLoading(true);
      }
      try {
        const next = await monitorApi.list(filters);
        if (active) {
          setData(next);
          hasData.current = true;
          setUpdatedAt(new Date());
          setLoadedFilterKey(filterKey);
        }
      } catch (loadError: unknown) {
        if (active)
          setError(messageFrom(loadError, "Unable to load monitors."));
      } finally {
        inFlight = false;
        if (active) {
          setLoading(false);
          setFetching(false);
        }
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [filters, filterKey, version, visible]);

  return {
    filters,
    data,
    loading,
    fetching,
    error,
    updatedAt,
    loadedFilterKey,
    refresh,
    updateFilters,
  };
}

export function useSparklines(
  ids: readonly string[],
  refreshKey = "",
  enabled = true,
): QueryState<SparklineMap> {
  const idsKey = [...new Set(ids)].sort().join(",");
  const [data, setData] = useState<SparklineMap | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [version, setVersion] = useState(0);
  const hasData = useRef(false);
  const visible = usePageVisibility();
  const refresh = useCallback(() => setVersion((value) => value + 1), []);
  useEffect(() => {
    if (!idsKey || !enabled) {
      return;
    }
    if (!visible) return;
    let active = true;
    let inFlight = false;
    const load = async () => {
      if (inFlight) return;
      inFlight = true;
      if (active) {
        setFetching(true);
        setError("");
        if (!hasData.current) setLoading(true);
      }
      try {
        const next = await checkResultsApi.sparklines(idsKey.split(","));
        if (active) {
          setData(next);
          hasData.current = true;
          setUpdatedAt(new Date());
        }
      } catch (loadError: unknown) {
        if (active)
          setError(messageFrom(loadError, "Unable to load sparkline data."));
      } finally {
        inFlight = false;
        if (active) {
          setLoading(false);
          setFetching(false);
        }
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [enabled, idsKey, refreshKey, version, visible]);
  return { data, loading, fetching, error, updatedAt, refresh };
}
