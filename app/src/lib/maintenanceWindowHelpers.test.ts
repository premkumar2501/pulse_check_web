import assert from "node:assert/strict";
import { test } from "node:test";
import { editableFieldsForStatus, formatCountdown, formatWindowDuration, intervalsOverlap, localDateTimeToUtcIso, utcIsoToLocalDateTime, validateMaintenanceWindow, type WindowFormValues } from "./maintenanceWindowHelpers.ts";

test("local datetime conversion round trips in a non-UTC browser timezone", () => {
  const previousZone = process.env.TZ;
  process.env.TZ = "Asia/Kolkata";
  try {
    assert.equal(localDateTimeToUtcIso("2026-12-14T10:00"), "2026-12-14T04:30:00.000Z");
    assert.equal(utcIsoToLocalDateTime("2026-12-14T04:30:00.000Z"), "2026-12-14T10:00");
  } finally {
    if (previousZone === undefined) delete process.env.TZ;
    else process.env.TZ = previousZone;
  }
});

test("local conversion follows daylight saving offsets before and after the spring change", () => {
  const previousZone = process.env.TZ;
  process.env.TZ = "America/New_York";
  try {
    assert.equal(localDateTimeToUtcIso("2026-03-08T01:30"), "2026-03-08T06:30:00.000Z");
    assert.equal(localDateTimeToUtcIso("2026-03-08T03:30"), "2026-03-08T07:30:00.000Z");
    assert.equal(utcIsoToLocalDateTime("2026-03-08T07:30:00.000Z"), "2026-03-08T03:30");
  } finally {
    if (previousZone === undefined) delete process.env.TZ;
    else process.env.TZ = previousZone;
  }
});

test("window validation checks end ordering, duration, past end, and start horizon", () => {
  const now = Date.parse("2026-01-01T00:00:00Z");
  const valid: WindowFormValues = { title: "Planned work", description: "", monitors: ["m1"], startsAt: "2026-01-02T10:00", endsAt: "2026-01-02T11:00", suppressAlerts: true };
  assert.deepEqual(validateMaintenanceWindow(valid, now), {});
  assert.ok(validateMaintenanceWindow({ ...valid, endsAt: "2026-01-02T09:00" }, now).endsAt);
  assert.ok(validateMaintenanceWindow({ ...valid, endsAt: "2026-01-10T10:00" }, now).endsAt);
  assert.ok(validateMaintenanceWindow({ ...valid, endsAt: "2025-12-31T23:00" }, now).endsAt);
  assert.ok(validateMaintenanceWindow({ ...valid, startsAt: "2027-01-02T00:01" }, now).startsAt);
});

test("edit fields follow the window lifecycle", () => {
  assert.equal(editableFieldsForStatus("upcoming").size, 6);
  assert.deepEqual([...editableFieldsForStatus("active")], ["title", "description", "endsAt"]);
  assert.equal(editableFieldsForStatus("completed").size, 0);
});

test("interval overlap and duration/countdown formatting are deterministic", () => {
  assert.equal(intervalsOverlap("2026-01-01T10:00:00Z", "2026-01-01T12:00:00Z", "2026-01-01T11:00:00Z", "2026-01-01T13:00:00Z"), true);
  assert.equal(intervalsOverlap("2026-01-01T10:00:00Z", "2026-01-01T11:00:00Z", "2026-01-01T11:00:00Z", "2026-01-01T12:00:00Z"), false);
  assert.equal(formatWindowDuration("2026-01-01T10:00:00Z", "2026-01-01T12:30:00Z"), "2 h 30 min");
  assert.equal(formatCountdown("2026-01-01T10:42:00Z", Date.parse("2026-01-01T10:00:00Z")), "Ends in 42 min");
});
