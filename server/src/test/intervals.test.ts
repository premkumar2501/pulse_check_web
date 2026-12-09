import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canEditWindow,
  getWindowStatus,
  isWithin,
  mergeIntervals,
  overlaps,
} from "./intervals.js";

const date = (value: string) => new Date(value);

test("overlaps handles touching, nested, and disjoint intervals", () => {
  assert.equal(
    overlaps(
      { start: date("2026-01-01T10:00:00Z"), end: date("2026-01-01T11:00:00Z") },
      { start: date("2026-01-01T11:00:00Z"), end: date("2026-01-01T12:00:00Z") },
    ),
    false,
  );
  assert.equal(
    overlaps(
      { start: date("2026-01-01T10:00:00Z"), end: date("2026-01-01T13:00:00Z") },
      { start: date("2026-01-01T11:00:00Z"), end: date("2026-01-01T12:00:00Z") },
    ),
    true,
  );
  assert.equal(
    overlaps(
      { start: date("2026-01-01T08:00:00Z"), end: date("2026-01-01T09:00:00Z") },
      { start: date("2026-01-01T10:00:00Z"), end: date("2026-01-01T11:00:00Z") },
    ),
    false,
  );
});

test("mergeIntervals sorts and merges overlapping and touching intervals", () => {
  const merged = mergeIntervals([
    { start: date("2026-01-01T12:00:00Z"), end: date("2026-01-01T13:00:00Z") },
    { start: date("2026-01-01T08:00:00Z"), end: date("2026-01-01T10:00:00Z") },
    { start: date("2026-01-01T09:00:00Z"), end: date("2026-01-01T09:30:00Z") },
    { start: date("2026-01-01T10:00:00Z"), end: date("2026-01-01T11:00:00Z") },
  ]);
  assert.deepEqual(
    merged.map(({ start, end }) => [start.toISOString(), end.toISOString()]),
    [
      ["2026-01-01T08:00:00.000Z", "2026-01-01T11:00:00.000Z"],
      ["2026-01-01T12:00:00.000Z", "2026-01-01T13:00:00.000Z"],
    ],
  );
});

test("window status and interval membership use inclusive starts and exclusive ends", () => {
  const window = {
    startsAt: date("2026-01-01T10:00:00Z"),
    endsAt: date("2026-01-01T11:00:00Z"),
  };
  assert.equal(getWindowStatus(window, date("2026-01-01T09:59:59Z")), "upcoming");
  assert.equal(getWindowStatus(window, window.startsAt), "active");
  assert.equal(getWindowStatus(window, window.endsAt), "completed");
  assert.equal(
    isWithin(
      { start: window.startsAt, end: window.endsAt },
      window.startsAt,
    ),
    true,
  );
  assert.equal(
    isWithin(
      { start: window.startsAt, end: window.endsAt },
      window.endsAt,
    ),
    false,
  );
});

test("active windows only allow title, description, and future endsAt edits", () => {
  const now = date("2026-01-01T10:00:00Z");
  assert.equal(canEditWindow("active", { title: "Updated" }, now), true);
  assert.equal(
    canEditWindow("active", { endsAt: date("2026-01-01T11:00:00Z") }, now),
    true,
  );
  assert.equal(
    canEditWindow("active", { endsAt: now }, now),
    false,
  );
  assert.equal(canEditWindow("active", { startsAt: now }, now), false);
  assert.equal(canEditWindow("active", { monitors: [] }, now), false);
  assert.equal(canEditWindow("completed", { title: "Updated" }, now), false);
  assert.equal(canEditWindow("upcoming", { monitors: [] }, now), true);
});
