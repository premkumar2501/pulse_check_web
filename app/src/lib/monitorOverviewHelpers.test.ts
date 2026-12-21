import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildSparklineGeometry,
  combinePausedMaintenance,
  filtersFromQuery,
  formatAverageUptime,
  formatMonitorInterval,
  formatOverviewRelativeTime,
  scaleSparklineValues,
  sparklineTextAlternative,
} from "./monitorOverviewHelpers.ts";

test("sparkline scaling handles independent ranges, equal values, and gaps", () => {
  assert.deepEqual(scaleSparklineValues([10, null, 20]), [25, null, 3]);
  assert.deepEqual(scaleSparklineValues([5, 5, null]), [14, 14, null]);
});

test("sparkline geometry breaks paths at null samples and marks failures differently", () => {
  const geometry = buildSparklineGeometry([
    { responseMs: 10, success: true },
    { responseMs: 20, success: false },
    { responseMs: null, success: false },
    { responseMs: 15, success: true },
  ]);
  assert.equal(geometry.paths.length, 1);
  assert.equal(geometry.successMarkers.length, 2);
  assert.equal(geometry.failureMarkers.length, 1);
  assert.equal(geometry.valueCount, 3);
});

test("sparkline text reports average, maximum, gaps, and failures", () => {
  assert.equal(
    sparklineTextAlternative([
      { responseMs: 100, success: true },
      { responseMs: null, success: false },
      { responseMs: 300, success: false },
    ]),
    "Response time, last 24 hours: average 200 ms, highest 300 ms, 2 failed checks",
  );
});

test("overview formatting and URL filters remain bounded and predictable", () => {
  assert.equal(formatMonitorInterval(300), "5 min");
  assert.equal(formatAverageUptime(99.123), "99.12%");
  assert.equal(formatAverageUptime(null), "No data");
  assert.equal(combinePausedMaintenance(2, undefined), 2);
  assert.equal(
    formatOverviewRelativeTime(
      "2025-01-01T00:00:00.000Z",
      Date.parse("2025-01-01T00:05:00.000Z"),
    ),
    "5m ago",
  );
  assert.deepEqual(
    filtersFromQuery(
      new URLSearchParams(
        "page=3&limit=20&status=down&sortBy=name&order=asc&tag=prod",
      ),
    ),
    {
      page: 3,
      limit: 20,
      search: "",
      status: "down",
      tag: "prod",
      sortBy: "name",
      order: "asc",
    },
  );
  assert.equal(filtersFromQuery(new URLSearchParams("limit=50")).limit, 10);
});
