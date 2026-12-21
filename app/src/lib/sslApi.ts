import { apiClient } from "./apiClient";
import type { SslErrorCode, SslStatus } from "./monitorApi";

export type SslInfo =
  | { enabled: false }
  | {
      enabled: true;
      status: SslStatus;
      validFrom?: string | null;
      validTo?: string | null;
      daysRemaining?: number | null;
      issuer?: string | null;
      subject?: string | null;
      authorized?: boolean;
      authorizationError?: string | null;
      lastCheckedAt?: string | null;
      lastError?: SslErrorCode | null;
    };

export interface ExpiringCertificate {
  monitorId: string;
  name: string;
  hostname: string;
  validTo: string;
  daysRemaining: number;
  status: SslStatus;
}

export type SslCertificateSummary = ExpiringCertificate;

export interface SslSummary {
  counts: {
    valid: number;
    expiring: number;
    expired: number;
    invalid: number;
    error: number;
    unknown: number;
  };
  soonest: SslCertificateSummary[];
}

export interface ExpiringCertificatePage {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

function getMetaNumber(meta: Record<string, unknown> | undefined, key: keyof ExpiringCertificatePage, fallback: number): number {
  const value = meta?.[key];
  return typeof value === "number" ? value : fallback;
}

export const sslApi = {
  getMonitor: (monitorId: string) =>
    apiClient.get<SslInfo>(`/monitors/${encodeURIComponent(monitorId)}/ssl`),
  checkNow: (monitorId: string) =>
    apiClient.post<{ queued: true }>(`/monitors/${encodeURIComponent(monitorId)}/ssl/check-now`),
  async summary(): Promise<SslSummary> {
    const result = await apiClient.get<{
      counts: SslSummary["counts"];
      soonestExpiring?: SslCertificateSummary[];
      soonest?: SslCertificateSummary[];
    }>("/ssl/summary");
    return { counts: result.counts, soonest: result.soonest ?? result.soonestExpiring ?? [] };
  },
  async expiring(days: number, page: number, limit: number) {
    const params = new URLSearchParams({ days: String(days), page: String(page), limit: String(limit) });
    const result = await apiClient.getResult<SslCertificateSummary[]>(`/ssl/expiring?${params.toString()}`);
    return {
      items: result.data,
      meta: {
        page: getMetaNumber(result.meta, "page", page),
        limit: getMetaNumber(result.meta, "limit", limit),
        total: getMetaNumber(result.meta, "total", result.data.length),
        totalPages: getMetaNumber(result.meta, "totalPages", result.data.length ? 1 : 0),
      } satisfies ExpiringCertificatePage,
    };
  },
};
