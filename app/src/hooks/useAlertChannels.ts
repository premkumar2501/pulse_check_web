import { useCallback, useEffect, useState } from "react";
import {
  alertChannelsApi,
  type AlertChannel,
  type CreateAlertChannelInput,
  type UpdateAlertChannelInput,
  type AlertPage,
  type AlertLog,
} from "../lib/alertChannelsApi";
import { monitorApi } from "../lib/monitorApi";

function messageFrom(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "Unable to reach the server. Check your connection and try again.";
}

export function useAlertChannels(page = 1, limit = 10) {
  const [data, setData] = useState<AlertPage<AlertChannel> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshVersion, setRefreshVersion] = useState(0);
  const refresh = useCallback(
    () => setRefreshVersion((version) => version + 1),
    [],
  );
  useEffect(() => {
    let active = true;
    alertChannelsApi
      .list({ page, limit })
      .then((result) => {
        if (active) {
          setData(result);
          setError("");
        }
      })
      .catch((loadError: unknown) => {
        if (active) setError(messageFrom(loadError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, limit, refreshVersion]);
  return { data, loading, error, refresh };
}

export function useAlertChannel(channelId: string) {
  const [result, setResult] = useState<{
    channelId: string;
    channel: AlertChannel | null;
    error: string;
  }>({ channelId: "", channel: null, error: "" });
  const [refreshVersion, setRefreshVersion] = useState(0);
  const refresh = useCallback(
    () => setRefreshVersion((version) => version + 1),
    [],
  );
  useEffect(() => {
    let active = true;
    if (!channelId) return;
    alertChannelsApi
      .get(channelId)
      .then((result) => {
        if (active) {
          setResult({ channelId, channel: result, error: "" });
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setResult({
            channelId,
            channel: null,
            error: messageFrom(loadError),
          });
        }
      });
    return () => {
      active = false;
    };
  }, [channelId, refreshVersion]);
  const current = result.channelId === channelId;
  return {
    channel: current ? result.channel : null,
    loading: Boolean(channelId) && !current,
    error: current ? result.error : "",
    refresh,
  };
}

export function useAlertChannelMutations() {
  const [pendingId, setPendingId] = useState("");
  const create = useCallback(async (input: CreateAlertChannelInput) => {
    setPendingId("new");
    try {
      return await alertChannelsApi.create(input);
    } finally {
      setPendingId("");
    }
  }, []);
  const update = useCallback(
    async (channelId: string, input: UpdateAlertChannelInput) => {
      setPendingId(channelId);
      try {
        return await alertChannelsApi.update(channelId, input);
      } finally {
        setPendingId("");
      }
    },
    [],
  );
  const remove = useCallback(async (channelId: string) => {
    setPendingId(channelId);
    try {
      await alertChannelsApi.remove(channelId);
    } finally {
      setPendingId("");
    }
  }, []);
  return { create, update, remove, pendingId };
}

export function useTestChannel() {
  const [testingId, setTestingId] = useState("");
  const [cooldowns, setCooldowns] = useState<Record<string, number>>({});
  const test = useCallback(async (channelId: string) => {
    setTestingId(channelId);
    try {
      return await alertChannelsApi.test(channelId);
    } catch (error: unknown) {
      if (
        typeof error === "object" &&
        error !== null &&
        "status" in error &&
        error.status === 429
      ) {
        setCooldowns((current) => ({ ...current, [channelId]: 60 }));
      }
      throw error;
    } finally {
      setTestingId("");
    }
  }, []);
  useEffect(() => {
    if (!Object.values(cooldowns).some((seconds) => seconds > 0)) return;
    const timer = window.setInterval(() => {
      setCooldowns((current) => {
        const next: Record<string, number> = {};
        for (const [id, seconds] of Object.entries(current)) {
          if (seconds > 1) next[id] = seconds - 1;
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldowns]);
  return {
    test,
    testingId,
    cooldownFor: () => Math.max(0, ...Object.values(cooldowns)),
  };
}

export function useChannelLogs(channelId: string, page: number, limit = 10) {
  const requestKey = `${channelId}:${page}:${limit}`;
  const [result, setResult] = useState<{
    requestKey: string;
    data: AlertPage<AlertLog> | null;
    error: string;
  }>({ requestKey: "", data: null, error: "" });
  const [refreshVersion, setRefreshVersion] = useState(0);
  const refresh = useCallback(
    () => setRefreshVersion((version) => version + 1),
    [],
  );
  useEffect(() => {
    let active = true;
    if (!channelId) return;
    alertChannelsApi
      .logs(channelId, page, limit)
      .then((data) => {
        if (active) {
          setResult({ requestKey, data, error: "" });
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setResult({
            requestKey,
            data: null,
            error: messageFrom(loadError),
          });
        }
      });
    return () => {
      active = false;
    };
  }, [channelId, limit, page, refreshVersion, requestKey]);
  const current = result.requestKey === requestKey;
  return {
    data: current ? result.data : null,
    loading: Boolean(channelId) && !current && !result.error,
    error: current ? result.error : "",
    refresh,
  };
}

export function useMonitorNames(enabled: boolean) {
  const [names, setNames] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [refreshVersion, setRefreshVersion] = useState(0);
  const refresh = useCallback(
    () => setRefreshVersion((version) => version + 1),
    [],
  );
  useEffect(() => {
    let active = true;
    if (!enabled) return;
    const load = async () => {
      try {
        const firstPage = await monitorApi.list({
          page: 1,
          limit: 50,
          search: "",
          status: "",
          tag: "",
          sortBy: "name",
          order: "asc",
        });
        const monitors = [...firstPage.items];
        for (let page = 2; page <= firstPage.meta.totalPages; page += 1) {
          const next = await monitorApi.list({
            page,
            limit: 50,
            search: "",
            status: "",
            tag: "",
            sortBy: "name",
            order: "asc",
          });
          monitors.push(...next.items);
        }
        if (active) {
          setNames(Object.fromEntries(monitors.map((monitor) => [monitor._id, monitor.name])));
          setError("");
        }
      } catch (loadError: unknown) {
        if (active) setError(messageFrom(loadError));
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [enabled, refreshVersion]);
  return { names, error, refresh };
}

export function useMonitorChannels() {
  const [saving, setSaving] = useState(false);
  const save = useCallback(async (monitorId: string, channelIds: string[]) => {
    setSaving(true);
    try {
      return await alertChannelsApi.setForMonitor(monitorId, channelIds);
    } finally {
      setSaving(false);
    }
  }, []);
  return { save, saving };
}
