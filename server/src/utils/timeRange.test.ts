import assert from "node:assert/strict";
import { test } from "node:test";
import {
  calculateUptimePct,
  fillMissingBuckets,
  reshapeSparklines,
  resolveRange,
  type RawSeriesBucket,
} from "./timeRange.js";

test("resolveRange uses rolling UTC bounds and the configured bucket sizes", () => {
  const now = new Date("2026-12-06T15:45:00.000Z");
  assert.deepEqual(resolveRange("24h", now), {
    from: new Date("2026-12-05T15:45:00.000Z"),
    to: now,
    bucketUnit: "hour",
    bucketSize: 1,
  });
  assert.deepEqual(resolveRange("7d", now).bucketSize, 6);
  assert.deepEqual(resolveRange("30d", now).bucketUnit, "day");
  assert.deepEqual(resolveRange("90d", now).bucketUnit, "day");
});

test("gap filling emits empty buckets for a range with no results", () => {
  const range = {
    from: new Date("2026-12-06T10:20:00.000Z"),
    to: new Date("2026-12-06T12:20:00.000Z"),
    bucketUnit: "hour" as const,
    bucketSize: 1,
  };
  const points = fillMissingBuckets(range, []);
  assert.deepEqual(
    points.map(({ t, total, avgMs, successRate }) => ({
      t,
      total,
      avgMs,
      successRate,
    })),
    [
      {
        t: "2026-12-06T10:00:00.000Z",
        total: 0,
        avgMs: null,
        successRate: null,
      },
      {
        t: "2026-12-06T11:00:00.000Z",
        total: 0,
        avgMs: null,
        successRate: null,
      },
      {
        t: "2026-12-06T12:00:00.000Z",
        total: 0,
        avgMs: null,
        successRate: null,
      },
    ],
  );
});

test("gap filling handles an empty interval and a one-bucket interval", () => {
  assert.deepEqual(
    fillMissingBuckets(
      {
        from: new Date("2026-12-06T12:00:00.000Z"),
        to: new Date("2026-12-06T11:00:00.000Z"),
        bucketUnit: "hour",
        bucketSize: 1,
      },
      [],
    ),
    [],
  );
  assert.deepEqual(
    fillMissingBuckets(
      {
        from: new Date("2026-12-06T11:10:00.000Z"),
        to: new Date("2026-12-06T11:50:00.000Z"),
        bucketUnit: "hour",
        bucketSize: 1,
      },
      [],
    ),
    [
      {
        t: "2026-12-06T11:00:00.000Z",
        total: 0,
        failed: 0,
        successRate: null,
        avgMs: null,
        p95Ms: null,
      },
    ],
  );
});

test("gap filling preserves a single populated bucket and partial range edges", () => {
  const range = {
    from: new Date("2026-12-06T10:20:00.000Z"),
    to: new Date("2026-12-06T12:20:00.000Z"),
    bucketUnit: "hour" as const,
    bucketSize: 1,
  };
  const populated: RawSeriesBucket[] = [
    {
      t: new Date("2026-12-06T11:00:00.000Z"),
      total: 4,
      failed: 1,
      avgMs: 120,
      p95Ms: 180,
    },
  ];
  const points = fillMissingBuckets(range, populated);
  assert.equal(points.length, 3);
  assert.deepEqual(points[1], {
    t: "2026-12-06T11:00:00.000Z",
    total: 4,
    failed: 1,
    successRate: 75,
    avgMs: 120,
    p95Ms: 180,
  });
  assert.equal(points[0]?.total, 0);
  assert.equal(points[2]?.total, 0);
});

test("uptime is rounded to one decimal and null for no checks", () => {
  assert.equal(calculateUptimePct(3, 1), 66.7);
  assert.equal(calculateUptimePct(0, 0), null);
});

test("sparkline samples are returned oldest to newest for requested ids", () => {
  assert.deepEqual(
    reshapeSparklines(
      ["monitor-a", "monitor-empty"],
      [
        {
          monitorId: "monitor-a",
          samples: [
            { responseMs: 200, success: true },
            { responseMs: 100, success: false },
          ],
        },
      ],
    ),
    [
      {
        monitorId: "monitor-a",
        points: [
          { responseMs: 100, success: false },
          { responseMs: 200, success: true },
        ],
      },
      { monitorId: "monitor-empty", points: [] },
    ],
  );
});
