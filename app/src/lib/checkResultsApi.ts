import { apiClient } from "./apiClient";

export type CheckErrorCode =
  | "TIMEOUT"
  | "DNS_FAILED"
  | "CONNECTION_REFUSED"
  | "TLS_ERROR"
  | "UNSAFE_URL"
  | "UNKNOWN";

export interface CheckResult {
  checkedAt: string;
  success: boolean;
  statusCode?: number;
  responseMs?: number;
  error?: CheckErrorCode | string;
  failedAssertion?: string;
  attempt: number;
}

export interface CheckResultsPage {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface MonitorStats {
  uptimePct: number;
  avgMs: number;
  p95Ms: number;
  totalChecks: number;
  failedChecks: number;
  series: Array<{
    t: string;
    avgMs: number;
    successRate: number;
  }>;
}

export interface MonitorSummary {
  total: number;
  up: number;
  down: number;
  degraded: number;
  paused: number;
  pending: number;
  maintenance?: number;
  avgUptimePct30d: number | null;
}

export interface SparklinePoint {
  responseMs: number | null;
  success: boolean;
}

export interface SparklineResult {
  monitorId: string;
  points: SparklinePoint[];
}

export type SparklineMap = Record<string, SparklinePoint[]>;

export type StatsRange = "24h" | "7d" | "30d";

export interface CheckResultsQuery {
  page: number;
  limit: number;
  success?: boolean;
  from?: string;
  to?: string;
}

function monitorPath(id: string): string {
  return `/monitors/${encodeURIComponent(id)}`;
}

export const checkResultsApi = {
  monitorSummary: () => apiClient.get<MonitorSummary>("/monitors/summary"),
  async sparklines(ids: readonly string[]): Promise<SparklineMap> {
    if (ids.length === 0) return {};
    const query = new URLSearchParams({ ids: ids.join(",") });
    const items = await apiClient.get<SparklineResult[]>(`/monitors/sparklines?${query.toString()}`);
    return Object.fromEntries(items.map((item) => [item.monitorId, item.points]));
  },
  async list(id: string, query: CheckResultsQuery) {
    const params = new URLSearchParams({
      page: String(query.page),
      limit: String(query.limit),
    });
    if (query.success !== undefined) {
      params.set("success", String(query.success));
    }
    if (query.from) params.set("from", query.from);
    if (query.to) params.set("to", query.to);

    const result = await apiClient.getResult<CheckResult[]>(
      `${monitorPath(id)}/checks?${params.toString()}`,
    );
    const meta = result.meta;
    const readNumber = (key: keyof CheckResultsPage, fallback: number) => {
      const value = meta?.[key];
      return typeof value === "number" ? value : fallback;
    };

    return {
      items: result.data,
      meta: {
        page: readNumber("page", query.page),
        limit: readNumber("limit", query.limit),
        total: readNumber("total", result.data.length),
        totalPages: readNumber(
          "totalPages",
          result.data.length > 0 ? 1 : 0,
        ),
      } satisfies CheckResultsPage,
    };
  },
  stats: (id: string, range: StatsRange) =>
    apiClient.get<MonitorStats>(
      `${monitorPath(id)}/stats?range=${encodeURIComponent(range)}`,
    ),
};
