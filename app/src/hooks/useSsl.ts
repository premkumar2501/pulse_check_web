import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "../lib/apiClient";
import {
  sslApi,
  type ExpiringCertificatePage,
  type SslCertificateSummary,
  type SslInfo,
  type SslSummary,
} from "../lib/sslApi";

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

export function useMonitorSsl(monitorId: string, enabled = true) {
  const [data, setData] = useState<SslInfo | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const hasData = useRef(false);
  const refresh = useCallback(async (): Promise<SslInfo | null> => {
    if (!monitorId) return null;
    try {
      const next = await sslApi.getMonitor(monitorId);
      setData(next);
      hasData.current = true;
      setError("");
      return next;
    } catch (loadError: unknown) {
      setError(
        errorMessage(loadError, "Unable to load SSL certificate details."),
      );
      throw loadError;
    }
  }, [monitorId]);

  const retry = useCallback(
    () => setRefreshVersion((version) => version + 1),
    [],
  );

  useEffect(() => {
    if (!enabled || !monitorId) {
      return;
    }
    let active = true;
    let inFlight = false;
    const load = async () => {
      if (document.visibilityState === "hidden" || inFlight) return;
      inFlight = true;
      if (!hasData.current) setLoading(true);
      try {
        const next = await sslApi.getMonitor(monitorId);
        if (active) {
          setData(next);
          hasData.current = true;
          setError("");
        }
      } catch (loadError: unknown) {
        if (active)
          setError(
            errorMessage(loadError, "Unable to load SSL certificate details."),
          );
      } finally {
        inFlight = false;
        if (active) setLoading(false);
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 5 * 60_000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [enabled, monitorId, refreshVersion]);

  return { data, error, loading, refresh, retry };
}

export function useSslCheckNow(
  monitorId: string,
  refresh: () => Promise<SslInfo | null>,
) {
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const coolingDown = cooldown > 0;
  useEffect(() => {
    if (!coolingDown) return;
    const timer = window.setInterval(
      () => setCooldown((value) => Math.max(0, value - 1)),
      1000,
    );
    return () => window.clearInterval(timer);
  }, [coolingDown]);

  const check = useCallback(
    async (previousLastCheckedAt?: string | null) => {
      if (cooldown > 0 || checking) return;
      setError("");
      setMessage("");
      setChecking(true);
      try {
        await sslApi.checkNow(monitorId);
        setMessage("Check queued");
        const startedAt = Date.now();
        while (Date.now() - startedAt < 30_000) {
          await new Promise<void>((resolve) =>
            window.setTimeout(resolve, 3000),
          );
          if (document.visibilityState === "hidden") continue;
          const next = await refresh();
          if (
            next?.enabled &&
            next.lastCheckedAt &&
            next.lastCheckedAt !== previousLastCheckedAt
          ) {
            setMessage("Certificate details updated");
            return;
          }
        }
        setMessage("Still waiting. Refresh in a moment.");
      } catch (checkError: unknown) {
        if (checkError instanceof ApiError && checkError.status === 429) {
          setCooldown(30);
          setError("Please wait 30 seconds between checks.");
        } else if (
          checkError instanceof ApiError &&
          checkError.status === 409
        ) {
          setError(checkError.message);
        } else {
          setError(errorMessage(checkError, "Could not queue an SSL check."));
        }
      } finally {
        setChecking(false);
      }
    },
    [checking, cooldown, monitorId, refresh],
  );

  return {
    check,
    checking,
    cooldown,
    error,
    message,
    clearMessage: () => setMessage(""),
  };
}

interface DataState<T> {
  data: T | null;
  loading: boolean;
  error: string;
  refresh: () => void;
}

export function useSslSummary(
  pollInterval = 5 * 60_000,
): DataState<SslSummary> {
  const [data, setData] = useState<SslSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const hasData = useRef(false);
  const refresh = useCallback(() => setVersion((value) => value + 1), []);
  useEffect(() => {
    let active = true;
    let inFlight = false;
    const load = async () => {
      if (document.visibilityState === "hidden" || inFlight) return;
      inFlight = true;
      if (!hasData.current) setLoading(true);
      try {
        const next = await sslApi.summary();
        if (active) {
          setData(next);
          hasData.current = true;
          setError("");
        }
      } catch (loadError: unknown) {
        if (active)
          setError(errorMessage(loadError, "Unable to load SSL summary."));
      } finally {
        inFlight = false;
        if (active) setLoading(false);
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), pollInterval);
    const onVisibility = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [pollInterval, version]);
  return { data, loading, error, refresh };
}

export function useExpiringCertificates(
  days: number,
  page: number,
  limit = 10,
): DataState<{
  items: SslCertificateSummary[];
  meta: ExpiringCertificatePage;
}> {
  const [data, setData] = useState<{
    items: SslCertificateSummary[];
    meta: ExpiringCertificatePage;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const hasData = useRef(false);
  const refresh = useCallback(() => setVersion((value) => value + 1), []);
  useEffect(() => {
    let active = true;
    let inFlight = false;
    const load = async () => {
      if (document.visibilityState === "hidden" || inFlight) return;
      inFlight = true;
      if (!hasData.current) setLoading(true);
      try {
        const next = await sslApi.expiring(days, page, limit);
        if (active) {
          setData(next);
          hasData.current = true;
          setError("");
        }
      } catch (loadError: unknown) {
        if (active)
          setError(
            errorMessage(loadError, "Unable to load expiring certificates."),
          );
      } finally {
        inFlight = false;
        if (active) setLoading(false);
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 5 * 60_000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [days, limit, page, version]);
  return { data, loading, error, refresh };
}
