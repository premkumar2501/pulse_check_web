import { apiClient } from "./apiClient";

export type AlertChannelType = "email" | "slack" | "discord" | "webhook";
export type AlertEvent = "incident_opened" | "incident_resolved";
export type AlertLogStatus = "sent" | "failed" | "skipped";
export type AlertLogEvent = AlertEvent | "test";

export type AlertChannelConfig =
  | { to: string }
  | { webhookUrl: string }
  | { url: string; secret?: string };

interface AlertChannelBase {
  _id: string;
  name: string;
  events: AlertEvent[];
  cooldownMin: number;
  isActive: boolean;
  lastUsedAt?: string | null;
  lastStatus?: "sent" | "failed" | null;
  lastError?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type AlertChannel =
  | (AlertChannelBase & {
      type: "email";
      config: { to: string };
    })
  | (AlertChannelBase & {
      type: "slack" | "discord";
      config: { webhookUrl: string };
    })
  | (AlertChannelBase & {
      type: "webhook";
      config: { url: string; secret?: string };
    });

interface AlertChannelInputBase {
  name: string;
  events: AlertEvent[];
  cooldownMin: number;
  isActive: boolean;
}

export type CreateAlertChannelInput =
  | (AlertChannelInputBase & {
      type: "email";
      config: { to: string };
    })
  | (AlertChannelInputBase & {
      type: "slack" | "discord";
      config: { webhookUrl: string };
    })
  | (AlertChannelInputBase & {
      type: "webhook";
      config: { url: string; secret?: string };
    });

export interface UpdateAlertChannelInput {
  name?: string;
  events?: AlertEvent[];
  cooldownMin?: number;
  isActive?: boolean;
  config?:
    | { to?: string }
    | { webhookUrl?: string }
    | { url?: string; secret?: string };
}

export interface AlertLog {
  _id: string;
  event: AlertLogEvent;
  status: AlertLogStatus;
  reason?: string | null;
  attempts: number;
  sentAt: string;
  monitor?: string | { _id: string; name?: string } | null;
  incident?: string | { _id: string } | null;
}

export interface AlertPageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface AlertPage<T> {
  items: T[];
  meta: AlertPageMeta;
}

export interface AlertChannelFilters {
  page: number;
  limit: number;
  type?: AlertChannelType;
  isActive?: boolean;
}

function getMetaNumber(
  meta: Record<string, unknown> | undefined,
  key: keyof AlertPageMeta,
  fallback: number,
): number {
  const value = meta?.[key];
  return typeof value === "number" ? value : fallback;
}

function toPage<T>(
  items: T[],
  meta: Record<string, unknown> | undefined,
  page: number,
  limit: number,
): AlertPage<T> {
  return {
    items,
    meta: {
      page: getMetaNumber(meta, "page", page),
      limit: getMetaNumber(meta, "limit", limit),
      total: getMetaNumber(meta, "total", items.length),
      totalPages: getMetaNumber(meta, "totalPages", items.length ? 1 : 0),
    },
  };
}

export const alertChannelsApi = {
  async list(filters: AlertChannelFilters): Promise<AlertPage<AlertChannel>> {
    const params = new URLSearchParams({
      page: String(filters.page),
      limit: String(filters.limit),
    });
    if (filters.type) params.set("type", filters.type);
    if (filters.isActive !== undefined) {
      params.set("isActive", String(filters.isActive));
    }
    const result = await apiClient.getResult<AlertChannel[]>(
      `/alert-channels?${params.toString()}`,
    );
    return toPage(result.data, result.meta, filters.page, filters.limit);
  },
  get: (id: string) =>
    apiClient.get<AlertChannel>(`/alert-channels/${encodeURIComponent(id)}`),
  create: (input: CreateAlertChannelInput) =>
    apiClient.post<AlertChannel>("/alert-channels", input),
  update: (id: string, input: UpdateAlertChannelInput) =>
    apiClient.patch<AlertChannel>(
      `/alert-channels/${encodeURIComponent(id)}`,
      input,
    ),
  remove: (id: string) =>
    apiClient.delete<null>(`/alert-channels/${encodeURIComponent(id)}`),
  test: (id: string) =>
    apiClient.post<{ status: "sent" }>(
      `/alert-channels/${encodeURIComponent(id)}/test`,
    ),
  async logs(id: string, page = 1, limit = 10): Promise<AlertPage<AlertLog>> {
    const params = new URLSearchParams({
      page: String(page),
      limit: String(limit),
    });
    const result = await apiClient.getResult<AlertLog[]>(
      `/alert-channels/${encodeURIComponent(id)}/logs?${params.toString()}`,
    );
    return toPage(result.data, result.meta, page, limit);
  },
  setForMonitor: (monitorId: string, channelIds: string[]) =>
    apiClient.put<{ _id: string; alertChannels: string[] }>(
      `/monitors/${encodeURIComponent(monitorId)}/alert-channels`,
      { channelIds },
    ),
};
