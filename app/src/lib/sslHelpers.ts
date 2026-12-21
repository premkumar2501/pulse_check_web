import type { SslErrorCode, SslStatus } from "./monitorApi";

export const SSL_WARN_DAY_OPTIONS = [30, 14, 7, 3, 1] as const;
export const SSL_STATUS_THRESHOLDS = { healthyDays: 30, warningDays: 8 } as const;

export interface SslBadgeView {
  label: string;
  icon: string;
  tone: "success" | "warning" | "danger" | "neutral";
}

export function formatDaysLeft(days: number | null | undefined): string {
  if (days === null || days === undefined || !Number.isFinite(days)) return "Unknown";
  const wholeDays = Math.trunc(days);
  if (wholeDays === 0) return "Expires today";
  if (wholeDays < 0) return `Expired ${Math.abs(wholeDays)} day${wholeDays === -1 ? "" : "s"} ago`;
  return `${wholeDays} day${wholeDays === 1 ? "" : "s"} left`;
}

export function certificateLifetimePercent(validFrom?: string | null, validTo?: string | null, now = Date.now()): number | null {
  if (!validFrom || !validTo) return null;
  const start = Date.parse(validFrom);
  const end = Date.parse(validTo);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
  return Math.max(0, Math.min(100, Math.round(((end - now) / (end - start)) * 100)));
}

export function sslBadgeView(status: SslStatus | "disabled", daysRemaining?: number | null): SslBadgeView {
  if (status === "expiring" && typeof daysRemaining === "number" && daysRemaining >= SSL_STATUS_THRESHOLDS.healthyDays) {
    return { label: "Valid", icon: "✓", tone: "success" };
  }
  if (status === "valid" && typeof daysRemaining === "number" && daysRemaining < SSL_STATUS_THRESHOLDS.healthyDays) {
    return { label: "Expiring soon", icon: "!", tone: daysRemaining <= SSL_STATUS_THRESHOLDS.warningDays - 1 ? "danger" : "warning" };
  }
  switch (status) {
    case "valid": return { label: "Valid", icon: "✓", tone: "success" };
    case "expiring": return { label: "Expiring soon", icon: "!", tone: (daysRemaining ?? 30) <= SSL_STATUS_THRESHOLDS.warningDays - 1 ? "danger" : "warning" };
    case "expired": return { label: "Expired", icon: "×", tone: "danger" };
    case "invalid": return { label: "Invalid", icon: "×", tone: "danger" };
    case "error": return { label: "Error", icon: "!", tone: "danger" };
    case "unknown": return { label: "Pending", icon: "◷", tone: "neutral" };
    case "disabled": return { label: "Off", icon: "—", tone: "neutral" };
  }
}

export function authorizationErrorMessage(code?: string | null): string {
  switch (code) {
    case "DEPTH_ZERO_SELF_SIGNED_CERT":
    case "SELF_SIGNED_CERT_IN_CHAIN": return "Self-signed certificate: browsers will show a warning";
    case "HOSTNAME_MISMATCH":
    case "ERR_TLS_CERT_ALTNAME_INVALID": return "The certificate does not match this domain";
    case "UNABLE_TO_VERIFY_LEAF_SIGNATURE":
    case "UNABLE_TO_GET_ISSUER_CERT": return "The certificate chain is incomplete or untrusted";
    case "CERT_HAS_EXPIRED": return "The certificate has expired";
    default: return "The certificate is not trusted";
  }
}

export function sslErrorMessage(code?: SslErrorCode | string | null): string {
  switch (code) {
    case "TIMEOUT": return "Could not connect in time";
    case "DNS_FAILED": return "Domain could not be resolved";
    case "CONNECTION_REFUSED": return "Connection refused on the HTTPS port";
    case "TLS_ERROR": return "TLS handshake failed";
    case "UNSAFE_URL": return "This URL is not allowed";
    case "NOT_HTTPS": return "The URL is not HTTPS";
    default: return "The certificate check failed";
  }
}

export function isHttpsUrl(url: string): boolean {
  return /^https:\/\//i.test(url.trim());
}

export function validateWarnDays(days: readonly number[]): { valid: boolean; sorted: number[] } {
  const valid = days.length > 0 && new Set(days).size === days.length && days.every((day) => SSL_WARN_DAY_OPTIONS.includes(day as (typeof SSL_WARN_DAY_OPTIONS)[number]));
  return { valid, sorted: [...days].sort((left, right) => right - left) };
}

export function sslIndicatorLabel(status?: SslStatus): string | null {
  if (status === "expired") return "SSL expired";
  if (status === "invalid") return "SSL invalid";
  if (status === "expiring") return "SSL expiring";
  return null;
}
