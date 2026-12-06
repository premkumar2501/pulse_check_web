import { apiClient } from "./apiClient";

export type IncidentStatus = "open" | "acknowledged" | "resolved";
export type IncidentTimelineType =
  | "opened"
  | "acknowledged"
  | "note"
  | "resolved";

export interface IncidentMonitor {
  _id: string;
  name: string;
  url?: string;
}

export interface Incident {
  _id: string;
  owner?: string;
  status: IncidentStatus;
  cause: string;
  startedAt: string;
  acknowledgedAt?: string | null;
  acknowledgedBy?: string | null;
  resolvedAt?: string | null;
  durationSec?: number | null;
  failedChecks: number;
  monitor: IncidentMonitor | string | null;
  timeline: IncidentTimelineEntry[];
}

export interface IncidentTimelineEntry {
  at: string;
  type: IncidentTimelineType;
  message: string;
  by?: string | null;
}

export interface IncidentSummary {
  open: number;
  acknowledged: number;
  resolvedLast30d: number;
  avgDurationSecLast30d: number;
}

export interface IncidentPageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface IncidentFilters {
  page: number;
  limit: number;
  status?: IncidentStatus;
  monitorId?: string;
  from?: string;
  to?: string;
}

export interface IncidentPage {
  items: Incident[];
  meta: IncidentPageMeta;
}

function getMetaNumber(
  meta: Record<string, unknown> | undefined,
  key: keyof IncidentPageMeta,
  fallback: number,
): number {
  const value = meta?.[key];
  return typeof value === "number" ? value : fallback;
}

function localDateBoundary(date: string, endOfDay: boolean): string {
  const [year, month, day] = date.split("-").map(Number);
  const value = new Date(
    year,
    (month ?? 1) - 1,
    day ?? 1,
    endOfDay ? 23 : 0,
    endOfDay ? 59 : 0,
    endOfDay ? 59 : 0,
    endOfDay ? 999 : 0,
  );
  if (
    !Number.isFinite(value.getTime()) ||
    value.getFullYear() !== year ||
    value.getMonth() !== (month ?? 1) - 1 ||
    value.getDate() !== (day ?? 1)
  ) {
    return date;
  }
  return value.toISOString();
}

function normalizeDate(value: string | undefined, endOfDay: boolean): string | undefined {
  if (!value) return undefined;
  return /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? localDateBoundary(value, endOfDay)
    : value;
}

function listPath(filters: IncidentFilters): string {
  const params = new URLSearchParams({
    page: String(filters.page),
    limit: String(filters.limit),
  });
  if (filters.status) params.set("status", filters.status);
  if (filters.monitorId) params.set("monitorId", filters.monitorId);
  const from = normalizeDate(filters.from, false);
  const to = normalizeDate(filters.to, true);
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  return `/incidents?${params.toString()}`;
}

function asPage(
  items: Incident[],
  meta: Record<string, unknown> | undefined,
  page: number,
  limit: number,
): IncidentPage {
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

export const incidentApi = {
  async list(filters: IncidentFilters): Promise<IncidentPage> {
    const result = await apiClient.getResult<Incident[]>(listPath(filters));
    return asPage(result.data, result.meta, filters.page, filters.limit);
  },
  summary: () => apiClient.get<IncidentSummary>("/incidents/summary"),
  get: (id: string) =>
    apiClient.get<Incident>(`/incidents/${encodeURIComponent(id)}`),
  acknowledge: (id: string) =>
    apiClient.patch<Incident>(
      `/incidents/${encodeURIComponent(id)}/acknowledge`,
    ),
  addNote: (id: string, message: string) =>
    apiClient.post<Incident>(
      `/incidents/${encodeURIComponent(id)}/notes`,
      { message },
    ),
  async listForMonitor(
    monitorId: string,
    page = 1,
    limit = 5,
  ): Promise<IncidentPage> {
    const params = new URLSearchParams({
      page: String(page),
      limit: String(limit),
    });
    const result = await apiClient.getResult<Incident[]>(
      `/monitors/${encodeURIComponent(monitorId)}/incidents?${params.toString()}`,
    );
    return asPage(result.data, result.meta, page, limit);
  },
};
