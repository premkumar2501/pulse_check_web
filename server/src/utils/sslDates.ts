export type SslStatus =
  | "unknown"
  | "valid"
  | "expiring"
  | "expired"
  | "invalid"
  | "error";

export type SslDateInput = Date | string | number;

export interface DeriveSslStatusInput {
  validTo: SslDateInput;
  authorized: boolean;
  authorizationError?: string | null;
  warnDays: readonly number[];
  now?: Date;
}

function timestamp(value: SslDateInput, label: string): number {
  const result = value instanceof Date ? value.getTime() : new Date(value).getTime();
  if (!Number.isFinite(result)) throw new RangeError(`${label} must be a valid date.`);
  return result;
}

/** Returns full UTC days until expiry, flooring partial days and returning a negative value after expiry. */
export function daysRemaining(validTo: SslDateInput, now = new Date()): number {
  const expiry = timestamp(validTo, "validTo");
  const current = timestamp(now, "now");
  return Math.floor((expiry - current) / 86_400_000);
}

/** Derives the certificate state from the current certificate and configured warning thresholds. */
export function deriveSslStatus({
  validTo,
  authorized,
  authorizationError,
  warnDays,
  now = new Date(),
}: DeriveSslStatusInput): SslStatus {
  const expiry = timestamp(validTo, "validTo");
  const current = timestamp(now, "now");
  if (expiry <= current || authorizationError === "CERT_HAS_EXPIRED") return "expired";
  if (!authorized) return "invalid";
  const largestThreshold = Math.max(0, ...warnDays.filter(Number.isFinite));
  return daysRemaining(new Date(expiry), new Date(current)) <= largestThreshold
    ? "expiring"
    : "valid";
}

/** Returns the smallest newly crossed warning threshold, or null when there is no new warning to send. */
export function nextThreshold(
  daysLeft: number,
  warnDays: readonly number[],
  lastAlertThreshold: number | null,
): number | null {
  if (!Number.isFinite(daysLeft) || daysLeft < 0) return null;
  const crossed = [...new Set(warnDays)]
    .filter((threshold) =>
      Number.isInteger(threshold) &&
      threshold > 0 &&
      daysLeft <= threshold &&
      (lastAlertThreshold === null || threshold < lastAlertThreshold),
    )
    .sort((left, right) => left - right);
  return crossed[0] ?? null;
}

/** Reports a renewal only when the fingerprint changes and the new certificate expires later. */
export function isRenewal(
  previousFingerprint: string | null | undefined,
  newFingerprint: string | null | undefined,
  previousValidTo: SslDateInput | null | undefined,
  newValidTo: SslDateInput | null | undefined,
): boolean {
  if (!previousFingerprint || !newFingerprint || !previousValidTo || !newValidTo) {
    return false;
  }
  try {
    return previousFingerprint.toLowerCase() !== newFingerprint.toLowerCase() &&
      timestamp(newValidTo, "newValidTo") > timestamp(previousValidTo, "previousValidTo");
  } catch {
    return false;
  }
}
