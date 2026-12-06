import { useCallback, useEffect, useRef, useState } from "react";
import {
  incidentApi,
  type Incident,
  type IncidentFilters,
  type IncidentPage,
  type IncidentSummary,
} from "../lib/incidentApi";
import { ApiError } from "../lib/apiClient";

function messageFrom(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Unable to reach the server. Check your connection and try again.";
}

export interface IncidentSummaryState {
  data: IncidentSummary | null;
  loading: boolean;
  error: string;
  updatedAt: Date | null;
  refresh: () => void;
}

export function useIncidentSummary(
  pollInterval = 60_000,
): IncidentSummaryState {
  const [data, setData] = useState<IncidentSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const refresh = useCallback(
    () => setRefreshVersion((version) => version + 1),
    [],
  );
  const hasData = useRef(false);

  useEffect(() => {
    let active = true;
    let requestInFlight = false;
    const load = async () => {
      if (document.visibilityState === "hidden" || requestInFlight) return;
      requestInFlight = true;
      setError("");
      if (!hasData.current) setLoading(true);
      try {
        const result = await incidentApi.summary();
        if (active) {
          setData(result);
          setUpdatedAt(new Date());
          hasData.current = true;
        }
      } catch (loadError: unknown) {
        if (active) setError(messageFrom(loadError));
      } finally {
        requestInFlight = false;
        if (active) setLoading(false);
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), pollInterval);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [pollInterval, refreshVersion]);

  return { data, loading, error, updatedAt, refresh };
}

export interface IncidentsState {
  data: IncidentPage | null;
  loading: boolean;
  error: string;
  updatedAt: Date | null;
  refresh: () => void;
}

export function useIncidents(filters: IncidentFilters): IncidentsState {
  const [data, setData] = useState<IncidentPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const refresh = useCallback(
    () => setRefreshVersion((version) => version + 1),
    [],
  );
  const hasData = useRef(false);

  useEffect(() => {
    let active = true;
    let requestInFlight = false;
    const load = async () => {
      if (document.visibilityState === "hidden" || requestInFlight) return;
      requestInFlight = true;
      setError("");
      if (!hasData.current) setLoading(true);
      try {
        const result = await incidentApi.list(filters);
        if (active) {
          setData(result);
          setUpdatedAt(new Date());
          hasData.current = true;
        }
      } catch (loadError: unknown) {
        if (active) setError(messageFrom(loadError));
      } finally {
        requestInFlight = false;
        if (active) setLoading(false);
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
  }, [filters, refreshVersion]);

  return { data, loading, error, updatedAt, refresh };
}

export interface IncidentDetailState {
  incident: Incident | null;
  loading: boolean;
  error: string;
  notFound: boolean;
  updatedAt: Date | null;
  refresh: () => void;
}

export function useIncident(id: string): IncidentDetailState {
  const [result, setResult] = useState<{
    id: string;
    incident: Incident | null;
    error: string;
    notFound: boolean;
    updatedAt: Date | null;
  }>({ id: "", incident: null, error: "", notFound: false, updatedAt: null });
  const [refreshVersion, setRefreshVersion] = useState(0);
  const refresh = useCallback(
    () => setRefreshVersion((version) => version + 1),
    [],
  );
  const currentIncident =
    result.id === id ? result.incident : null;
  const status = currentIncident?.status;

  useEffect(() => {
    let active = true;
    let requestInFlight = false;
    const load = async () => {
      if (document.visibilityState === "hidden" || requestInFlight || !id) return;
      requestInFlight = true;
      try {
        const incident = await incidentApi.get(id);
        if (active) {
          setResult({
            id,
            incident,
            error: "",
            notFound: false,
            updatedAt: new Date(),
          });
        }
      } catch (loadError: unknown) {
        if (active) {
          setResult((current) => ({
            id,
            incident: current.id === id ? current.incident : null,
            error: messageFrom(loadError),
            notFound: loadError instanceof ApiError && loadError.status === 404,
            updatedAt: current.id === id ? current.updatedAt : null,
          }));
        }
      } finally {
        requestInFlight = false;
      }
    };
    void load();
    const timer =
      status === "open" || status === "acknowledged"
        ? window.setInterval(() => void load(), 15_000)
        : undefined;
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      active = false;
      if (timer !== undefined) window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [id, refreshVersion, status]);

  return {
    incident: currentIncident,
    loading: result.id !== id || !result.incident && !result.error,
    error: result.id === id ? result.error : "",
    notFound: result.id === id && result.notFound,
    updatedAt: result.id === id ? result.updatedAt : null,
    refresh,
  };
}

export function useAcknowledgeIncident() {
  const [pending, setPending] = useState(false);
  const acknowledge = useCallback(async (id: string) => {
    setPending(true);
    try {
      return await incidentApi.acknowledge(id);
    } finally {
      setPending(false);
    }
  }, []);
  return { acknowledge, pending };
}

export function useAddIncidentNote() {
  const [pending, setPending] = useState(false);
  const addNote = useCallback(async (id: string, message: string) => {
    setPending(true);
    try {
      return await incidentApi.addNote(id, message);
    } finally {
      setPending(false);
    }
  }, []);
  return { addNote, pending };
}

export function useMonitorIncidents(monitorId: string) {
  const [result, setResult] = useState<{
    monitorId: string;
    data: IncidentPage | null;
    error: string;
  }>({ monitorId: "", data: null, error: "" });
  const [loading, setLoading] = useState(true);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const refresh = useCallback(
    () => setRefreshVersion((version) => version + 1),
    [],
  );
  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!monitorId || document.visibilityState === "hidden") return;
      try {
        const page = await incidentApi.listForMonitor(monitorId, 1, 5);
        if (active) setResult({ monitorId, data: page, error: "" });
      } catch (loadError: unknown) {
        if (active) {
          setResult({
            monitorId,
            data: null,
            error: messageFrom(loadError),
          });
        }
      } finally {
        if (active) setLoading(false);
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
  }, [monitorId, refreshVersion]);
  const current = result.monitorId === monitorId;
  return {
    data: current ? result.data : null,
    loading: !current || loading,
    error: current ? result.error : "",
    refresh,
  };
}
