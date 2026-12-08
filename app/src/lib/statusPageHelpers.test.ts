import assert from "node:assert/strict";
import test from "node:test";
import {
  buildUptimeTextAlternative,
  formatDuration,
  formatRelativeTime,
  getBannerConfig,
  getDaySegmentStyle,
  getAccessibleBrandColor,
  getContrastRatioOnWhite,
  hasReadableBrandColor,
  isValidStatusSlug,
} from "./statusPageHelpers.ts";

test("status slug validation matches the API's public URL rules", () => {
  assert.equal(isValidStatusSlug("payments-api"), true);
  assert.equal(isValidStatusSlug("ab"), false);
  assert.equal(isValidStatusSlug("-api"), false);
  assert.equal(isValidStatusSlug("api-"), false);
  assert.equal(isValidStatusSlug("Admin"), false);
  assert.equal(isValidStatusSlug("status"), false);
});

test("relative time and duration helpers produce readable labels", () => {
  assert.equal(
    formatRelativeTime("2026-01-01T00:01:00Z", Date.parse("2026-01-01T00:00:00Z")),
    "in 1 minute",
  );
  assert.equal(formatDuration(360), "6 minutes");
  assert.equal(formatDuration(0), "less than a minute");
});

test("status mappings include semantic labels and distinguishable day styles", () => {
  assert.equal(getBannerConfig("major_outage").label, "Major outage");
  assert.equal(getBannerConfig("under_maintenance").label, "Under maintenance");
  assert.equal(getDaySegmentStyle("degraded").label, "Degraded");
  assert.notEqual(
    getDaySegmentStyle("degraded").className,
    getDaySegmentStyle("operational").className,
  );
});

test("uptime text alternative summarizes outages and no-data ranges", () => {
  assert.equal(
    buildUptimeTextAlternative(
      [
        { status: "operational" },
        { status: "outage" },
        { status: "degraded" },
      ],
      99.9,
    ),
    "Last 3 days: 99.9% uptime, 1 day with outages, 1 degraded day",
  );
  assert.equal(
    buildUptimeTextAlternative([{ status: "no_data" }], null),
    "Last 1 day: no data",
  );
});

test("brand text contrast uses WCAG contrast against white", () => {
  assert.equal(hasReadableBrandColor("#ffffff"), false);
  assert.equal(hasReadableBrandColor("#1d4ed8"), true);
  assert.ok(getContrastRatioOnWhite("#1d4ed8") >= 4.5);
  assert.ok(hasReadableBrandColor(getAccessibleBrandColor("#ffffff")));
});
