import assert from "node:assert/strict";
import { test } from "node:test";
import {
  dayBucketStart,
  hourBucketStart,
  mergeHourlyRollups,
} from "./buckets.js";

test("hour and day bucket boundaries align in UTC", () => {
  const date = new Date("2025-03-09T23:47:12.345Z");
  assert.equal(hourBucketStart(date).toISOString(), "2025-03-09T23:00:00.000Z");
  assert.equal(dayBucketStart(date).toISOString(), "2025-03-09T00:00:00.000Z");
});

test("daily metrics sum counts and weight average response time by successes", () => {
  const daily = mergeHourlyRollups([
    {
      totalChecks: 5,
      successChecks: 4,
      avgMs: 100,
      minMs: 80,
      maxMs: 130,
      p95Ms: 125,
      downtimeSec: 60,
    },
    {
      totalChecks: 3,
      successChecks: 2,
      avgMs: 200,
      minMs: 175,
      maxMs: 230,
      p95Ms: 225,
      downtimeSec: 120,
    },
  ]);
  assert.deepEqual(daily, {
    totalChecks: 8,
    successChecks: 6,
    uptimePct: 75,
    avgMs: 133.33333333333334,
    minMs: 80,
    maxMs: 230,
    p95Ms: 225,
    downtimeSec: 180,
  });
});

test("daily merge returns null for no hourly data and null latency without successes", () => {
  assert.equal(mergeHourlyRollups([]), null);
  assert.deepEqual(
    mergeHourlyRollups([
      {
        totalChecks: 2,
        successChecks: 0,
        avgMs: null,
        minMs: null,
        maxMs: null,
        p95Ms: null,
        downtimeSec: 900,
      },
    ]),
    {
      totalChecks: 2,
      successChecks: 0,
      uptimePct: 0,
      avgMs: null,
      minMs: null,
      maxMs: null,
      p95Ms: null,
      downtimeSec: 900,
    },
  );
});
