import type { CheckErrorCode } from "./checkResultsApi";

const errorLabels: Record<CheckErrorCode, string> = {
  TIMEOUT: "The request timed out",
  DNS_FAILED: "The hostname could not be resolved",
  CONNECTION_REFUSED: "The connection was refused",
  TLS_ERROR: "The TLS certificate could not be verified",
  UNSAFE_URL: "The URL was blocked for safety",
  UNKNOWN: "An unknown connection error occurred",
};

const assertionLabels: Record<string, string> = {
  expectedStatus: "The response status did not match the expected status",
  bodyContains: "The response body did not match the assertion",
  jsonPath: "The JSON response did not match the assertion",
  maxResponseMs: "The response exceeded the configured time limit",
  header: "A response header did not match the assertion",
};

export function formatRelativeTime(
  value?: string | Date,
  now = Date.now(),
): string {
  if (!value) return "Not checked yet";
  const timestamp = value instanceof Date ? value.getTime() : Date.parse(value);
  if (!Number.isFinite(timestamp)) return "Not checked yet";

  const difference = timestamp - now;
  const seconds = Math.round(Math.abs(difference) / 1000);
  if (seconds < 5 && difference <= 0) return "just now";

  const units: Array<[number, string]> = [
    [60 * 60 * 24, "d"],
    [60 * 60, "h"],
    [60, "m"],
    [1, "s"],
  ];
  const [unitSeconds, unitLabel] =
    units.find(([unit]) => seconds >= unit) ?? units[units.length - 1];
  const amount = Math.max(1, Math.floor(seconds / unitSeconds));
  const relative = `${amount}${unitLabel}`;
  return difference > 0 ? `in ${relative}` : `${relative} ago`;
}

export function formatAbsoluteTime(value?: string | Date): string {
  if (!value) return "Not checked yet";
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "Not checked yet" : date.toLocaleString();
}

export function formatCheckFailure(
  error?: string,
  failedAssertion?: string,
): string {
  if (error && Object.hasOwn(errorLabels, error)) {
    return errorLabels[error as CheckErrorCode];
  }
  if (failedAssertion && assertionLabels[failedAssertion]) {
    return assertionLabels[failedAssertion];
  }
  return "The check failed. See the monitor configuration for details.";
}

export function normalizeSuccessRate(value: number): number {
  return Math.min(100, Math.max(0, value <= 1 ? value * 100 : value));
}
