import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "../lib/apiClient";
import {
  maintenanceWindowsApi,
  type MaintenanceWindow,
  type MaintenanceWindowFilters,
  type MaintenanceWindowPage,
  type MaintenanceWindowInput,
  type MaintenanceWindowUpdateInput,
} from "../lib/maintenanceWindowsApi";

const emptyFilters: MaintenanceWindowFilters = {};
const emptyPage: MaintenanceWindowPage = {
  items: [],
  meta: { page: 1, limit: 10, total: 0, totalPages: 0 },
};

interface MaintenanceWindowsResult {
  key: string;
  page: MaintenanceWindowPage | null;
  loading: boolean;
  error: string;
  updatedAt: Date | null;
}

export function useMaintenanceWindows(
  filters: MaintenanceWindowFilters = emptyFilters,
) {
  const [refreshVersion, setRefreshVersion] = useState(0);
  const filtersRef = useRef(filters);
  filtersRef.current = filters;
  const [result, setResult] = useState<MaintenanceWindowsResult>({
    key: "",
    page: null,
    loading: true,
    error: "",
    updatedAt: null,
  });
  const queryKey = JSON.stringify(filters);
  const refresh = useCallback(
    () => setRefreshVersion((version) => version + 1),
    [],
  );
  useEffect(() => {
    const windows = result.key === queryKey ? result.page?.items ?? [] : [];
    const now = Date.now();
    const nextBoundary = windows
      .flatMap((item) => [new Date(item.startsAt).getTime(), new Date(item.endsAt).getTime()])
      .filter((time) => Number.isFinite(time) && time > now)
      .sort((left, right) => left - right)[0];
    if (nextBoundary === undefined) return;
    const timer = window.setTimeout(() => {
      if (document.visibilityState === "visible") refresh();
    }, Math.max(0, nextBoundary - now));
    return () => window.clearTimeout(timer);
  }, [queryKey, refresh, result]);

  useEffect(() => {
    let active = true;
    let requestInFlight = false;

    const load = async () => {
      if (document.visibilityState === "hidden" || requestInFlight) return;
      requestInFlight = true;
      setResult((current) => ({
        key: queryKey,
        page: current.key === queryKey ? current.page : null,
        loading: current.key !== queryKey || current.page === null,
        error: "",
        updatedAt: current.key === queryKey ? current.updatedAt : null,
      }));
      try {
        const page = await maintenanceWindowsApi.list(filtersRef.current);
        if (active) {
          setResult({
            key: queryKey,
            page,
            loading: false,
            error: "",
            updatedAt: new Date(),
          });
        }
      } catch (loadError: unknown) {
        if (active) {
          setResult((current) => ({
            ...current,
            key: queryKey,
            loading: false,
            error:
              loadError instanceof Error
                ? loadError.message
                : "Could not load maintenance windows.",
          }));
        }
      } finally {
        requestInFlight = false;
      }
    };

    void load();
    const timer = window.setInterval(() => void load(), 60_000);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    document.addEventListener("pulse-maintenance-changed", onVisibilityChange);

    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      document.removeEventListener("pulse-maintenance-changed", onVisibilityChange);
    };
  }, [queryKey, refreshVersion]);

  const current = result.key === queryKey;
  return {
    ...(!current || result.page === null ? emptyPage : result.page),
    loading: !current || result.loading,
    error: current ? result.error : "",
    updatedAt: current ? result.updatedAt : null,
    refresh,
  };
}

export interface MaintenanceWindowState {
  window: MaintenanceWindow | null;
  loading: boolean;
  error: string;
  notFound: boolean;
  refresh: () => void;
}

export function useMaintenanceWindow(id: string): MaintenanceWindowState {
  const [windowData, setWindowData] = useState<MaintenanceWindow | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notFound, setNotFound] = useState(false);
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((current) => current + 1), []);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setNotFound(false);
    const load = async () => {
      setError("");
      try {
        const item = await maintenanceWindowsApi.get(id);
        if (active) {
          setWindowData(item);
          setNotFound(false);
        }
      } catch (loadError: unknown) {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : "Could not load this maintenance window.");
          setNotFound(loadError instanceof ApiError && loadError.status === 404);
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    if (id) void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 60_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [id, version]);
  return { window: windowData, loading, error, notFound, refresh };
}

function invalidateMaintenanceViews(): void {
  window.dispatchEvent(new Event("pulse-maintenance-changed"));
  window.dispatchEvent(new Event("pulse-monitors-changed"));
}

export function useMaintenanceMutations() {
  const [pending, setPending] = useState(false);
  const create = useCallback(async (input: MaintenanceWindowInput) => {
    setPending(true);
    try { const result = await maintenanceWindowsApi.create(input); invalidateMaintenanceViews(); return result; }
    finally { setPending(false); }
  }, []);
  const update = useCallback(async (id: string, input: MaintenanceWindowUpdateInput) => {
    setPending(true);
    try { const result = await maintenanceWindowsApi.update(id, input); invalidateMaintenanceViews(); return result; }
    finally { setPending(false); }
  }, []);
  const endNow = useCallback(async (id: string) => {
    setPending(true);
    try { const result = await maintenanceWindowsApi.endNow(id); invalidateMaintenanceViews(); return result; }
    finally { setPending(false); }
  }, []);
  const remove = useCallback(async (id: string, force = false) => {
    setPending(true);
    try { await maintenanceWindowsApi.remove(id, force); invalidateMaintenanceViews(); }
    finally { setPending(false); }
  }, []);
  return { pending, create, update, endNow, remove };
}
