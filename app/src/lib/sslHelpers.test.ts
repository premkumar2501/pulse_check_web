import assert from "node:assert/strict";
import { test } from "node:test";
import {
  authorizationErrorMessage,
  certificateLifetimePercent,
  formatDaysLeft,
  isHttpsUrl,
  sslBadgeView,
  sslErrorMessage,
  sslIndicatorLabel,
  validateWarnDays,
} from "./sslHelpers.ts";

test("formats days remaining safely", () => {
    assert.equal(formatDaysLeft(42), "42 days left");
    assert.equal(formatDaysLeft(1), "1 day left");
    assert.equal(formatDaysLeft(0), "Expires today");
    assert.equal(formatDaysLeft(-3), "Expired 3 days ago");
    assert.equal(formatDaysLeft(Number.NaN), "Unknown");
});

test("guards lifetime percentage against invalid dates", () => {
    assert.equal(certificateLifetimePercent("invalid", "2026-02-01T00:00:00Z"), null);
    assert.equal(certificateLifetimePercent("2026-01-01T00:00:00Z", "2025-12-31T00:00:00Z"), null);
    assert.equal(certificateLifetimePercent("2026-01-01T00:00:00Z", "2026-01-11T00:00:00Z", Date.parse("2026-01-06T00:00:00Z")), 50);
});

test("maps states and backend error codes to readable labels", () => {
    assert.equal(sslBadgeView("valid", 5).label, "Expiring soon");
    assert.equal(sslBadgeView("expiring", 30).label, "Valid");
    assert.equal(sslBadgeView("invalid").label, "Invalid");
    assert.equal(authorizationErrorMessage("ERR_TLS_CERT_ALTNAME_INVALID"), "The certificate does not match this domain");
    assert.equal(authorizationErrorMessage("OTHER"), "The certificate is not trusted");
    assert.equal(sslErrorMessage("DNS_FAILED"), "Domain could not be resolved");
});

test("recognizes HTTPS and validates sorted warning thresholds", () => {
    assert.equal(isHttpsUrl(" HTTPS://example.test/path "), true);
    assert.equal(isHttpsUrl("http://example.test"), false);
    assert.deepEqual(validateWarnDays([3, 30, 7]), { valid: true, sorted: [30, 7, 3] });
    assert.equal(validateWarnDays([]).valid, false);
    assert.equal(validateWarnDays([2]).valid, false);
});

test("builds compact monitor-list SSL labels only for urgent states", () => {
    assert.equal(sslIndicatorLabel("expired"), "SSL expired");
    assert.equal(sslIndicatorLabel("invalid"), "SSL invalid");
    assert.equal(sslIndicatorLabel("valid"), null);
    assert.equal(sslIndicatorLabel("expiring"), "SSL expiring");
});
