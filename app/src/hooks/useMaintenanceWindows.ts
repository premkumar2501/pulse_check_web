import { useCallback, useEffect, useRef, useState } from "react";
import {
  maintenanceWindowsApi,
  type MaintenanceWindowFilters,
  type MaintenanceWindowPage,
} from "../lib/maintenanceWindowsApi";

const emptyFilters: MaintenanceWindowFilters = {};
const emptyPage: MaintenanceWindowPage = {
  items: [],
  meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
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
    const timer = window.setInterval(() => void load(), 30_000);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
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
