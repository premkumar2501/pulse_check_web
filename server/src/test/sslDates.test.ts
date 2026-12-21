import assert from "node:assert/strict";
import { test } from "node:test";
import {
  daysRemaining,
  deriveSslStatus,
  isRenewal,
  nextThreshold,
} from "../utils/sslDates.js";

test("daysRemaining floors full days using UTC timestamps", () => {
  const now = new Date("2026-01-01T00:00:00.000Z");
  assert.equal(daysRemaining("2026-01-15T23:59:59.000Z", now), 14);
  assert.equal(daysRemaining("2026-01-01T00:00:00.000Z", now), 0);
  assert.equal(daysRemaining("2025-12-31T23:59:59.999Z", now), -1);
});

test("SSL status handles exact thresholds, invalid certificates, and expiry", () => {
  const now = new Date("2026-01-01T00:00:00.000Z");
  const warnDays = [30, 14, 7, 3, 1];
  assert.equal(
    deriveSslStatus({ validTo: "2026-01-15T23:59:59.000Z", authorized: true, warnDays, now }),
    "expiring",
  );
  assert.equal(
    deriveSslStatus({ validTo: "2026-01-02T00:00:00.000Z", authorized: true, warnDays, now }),
    "expiring",
  );
  assert.equal(
    deriveSslStatus({ validTo: "2026-02-01T00:00:00.000Z", authorized: true, warnDays, now }),
    "valid",
  );
  assert.equal(
    deriveSslStatus({ validTo: "2025-12-31T23:59:59.000Z", authorized: true, warnDays, now }),
    "expired",
  );
  assert.equal(
    deriveSslStatus({ validTo: "2026-06-01T00:00:00.000Z", authorized: false, authorizationError: "DEPTH_ZERO_SELF_SIGNED_CERT", warnDays, now }),
    "invalid",
  );
  assert.equal(
    deriveSslStatus({ validTo: "2026-06-01T00:00:00.000Z", authorized: false, authorizationError: "CERT_HAS_EXPIRED", warnDays, now }),
    "expired",
  );
});

test("nextThreshold alerts once at a threshold and collapses skipped thresholds", () => {
  const warnDays = [30, 14, 7, 3, 1];
  assert.equal(nextThreshold(30, warnDays, null), 30);
  assert.equal(nextThreshold(14, warnDays, 30), 14);
  assert.equal(nextThreshold(14, warnDays, 14), null);
  assert.equal(nextThreshold(5, warnDays, null), 7);
  assert.equal(nextThreshold(2, warnDays, 30), 3);
  assert.equal(nextThreshold(-1, warnDays, null), null);
});

test("renewal requires a changed fingerprint and a later expiry, then resets threshold tracking", () => {
  const renewed = isRenewal(
    "aa:bb",
    "cc:dd",
    "2026-01-15T00:00:00.000Z",
    "2027-01-15T00:00:00.000Z",
  );
  assert.equal(renewed, true);
  assert.equal(nextThreshold(30, [30, 14, 7, 3, 1], renewed ? null : 30), 30);
  assert.equal(
    isRenewal("aa:bb", "aa:bb", "2026-01-15T00:00:00.000Z", "2027-01-15T00:00:00.000Z"),
    false,
  );
  assert.equal(
    isRenewal("aa:bb", "cc:dd", "2026-01-15T00:00:00.000Z", "2026-01-14T00:00:00.000Z"),
    false,
  );
});

test("invalid dates are rejected and leap-day differences use UTC", () => {
  assert.throws(() => daysRemaining("not a date"), RangeError);
  assert.throws(() => deriveSslStatus({ validTo: "invalid", authorized: true, warnDays: [30] }), RangeError);
  assert.equal(
    daysRemaining("2024-03-01T00:00:00.000Z", new Date("2024-02-28T00:00:00.000Z")),
    2,
  );
});
