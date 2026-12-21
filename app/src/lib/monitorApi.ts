import { apiClient } from "./apiClient";

export type MonitorMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD";
export type MonitorStatus =
  | "pending"
  | "up"
  | "down"
  | "degraded"
  | "paused"
  | "maintenance";

export interface MonitorAssertion {
  type: "bodyContains" | "jsonPath" | "maxResponseMs" | "header";
  target?: string;
  operator: "eq" | "neq" | "contains" | "lt" | "gt";
  value: unknown;
}

export interface Monitor {
  _id: string;
  owner: string;
  name: string;
  url: string;
  ssl?: MonitorSslSettings;
  sslWarnDays?: number[];
  method: MonitorMethod;
  headers: Record<string, string>;
  body?: string;
  intervalSec: 60 | 300 | 900 | 1800;
  timeoutMs: number;
  expectedStatus: number[];
  assertions: MonitorAssertion[];
  failureThreshold: number;
  recoveryThreshold: number;
  retryBeforeFail: boolean;
  status: MonitorStatus;
  isPaused: boolean;
  consecutiveFailures: number;
  consecutiveSuccesses: number;
  lastCheckedAt?: string;
  lastResponseMs?: number;
  nextCheckAt?: string;
  tags: string[];
  alertChannels: string[];
  activeIncident: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MonitorSslSettings {
  enabled: boolean;
  status?: SslStatus;
  validFrom?: string | null;
  validTo?: string | null;
  daysRemaining?: number | null;
  issuer?: string | null;
  subject?: string | null;
  authorized?: boolean;
  authorizationError?: string | null;
  lastCheckedAt?: string | null;
  lastError?: SslErrorCode | null;
}

export type SslStatus = "unknown" | "valid" | "expiring" | "expired" | "invalid" | "error";
export type SslErrorCode = "TIMEOUT" | "DNS_FAILED" | "CONNECTION_REFUSED" | "TLS_ERROR" | "UNSAFE_URL" | "NOT_HTTPS";

export interface MonitorWriteInput {
  name: string;
  url: string;
  sslCheck?: boolean;
  sslWarnDays?: number[];
  method?: MonitorMethod;
  headers?: Record<string, string>;
  body?: string;
  intervalSec?: 60 | 300 | 900 | 1800;
  timeoutMs?: number;
  expectedStatus?: number[];
  assertions?: MonitorAssertion[];
  failureThreshold?: number;
  recoveryThreshold?: number;
  retryBeforeFail?: boolean;
  tags?: string[];
  alertChannels?: string[];
}

export interface MonitorFilters {
  page: number;
  limit: number;
  search: string;
  status: MonitorStatus | "";
  tag: string;
  sortBy: "name" | "createdAt" | "status";
  order: "asc" | "desc";
}

export interface MonitorPage {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

function getMetaNumber(
  meta: Record<string, unknown> | undefined,
  key: keyof MonitorPage,
  fallback: number,
): number {
  const value = meta?.[key];
  return typeof value === "number" ? value : fallback;
}

function monitorPath(id: string): string {
  return `/monitors/${encodeURIComponent(id)}`;
}

export const monitorApi = {
  async list(filters: MonitorFilters) {
    const params = new URLSearchParams({
      page: String(filters.page),
      limit: String(filters.limit),
      sortBy: filters.sortBy,
      order: filters.order,
    });
    if (filters.search.trim()) params.set("search", filters.search.trim());
    if (filters.status) params.set("status", filters.status);
    if (filters.tag.trim()) params.set("tag", filters.tag.trim());

    const result = await apiClient.getResult<Monitor[]>(
      `/monitors?${params.toString()}`,
    );
    return {
      items: result.data,
      meta: {
        page: getMetaNumber(result.meta, "page", filters.page),
        limit: getMetaNumber(result.meta, "limit", filters.limit),
        total: getMetaNumber(result.meta, "total", result.data.length),
        totalPages: getMetaNumber(
          result.meta,
          "totalPages",
          result.data.length ? 1 : 0,
        ),
      } satisfies MonitorPage,
    };
  },
  get: (id: string) => apiClient.get<Monitor>(monitorPath(id)),
  create: (input: MonitorWriteInput) =>
    apiClient.post<Monitor>("/monitors", input),
  update: (id: string, input: Partial<MonitorWriteInput>) =>
    apiClient.patch<Monitor>(monitorPath(id), input),
  pause: (id: string) =>
    apiClient.patch<Monitor>(`${monitorPath(id)}/pause`),
  resume: (id: string) =>
    apiClient.patch<Monitor>(`${monitorPath(id)}/resume`),
  remove: (id: string) => apiClient.delete<null>(monitorPath(id)),
};
