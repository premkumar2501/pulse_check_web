import assert from "node:assert/strict";
import test from "node:test";
import {
  decideTransition,
  type IncidentTransitionInput,
} from "./incident-policy.js";

const defaults: IncidentTransitionInput = {
  hasActiveIncident: false,
  consecutiveFailures: 0,
  consecutiveSuccesses: 0,
  failureThreshold: 3,
  recoveryThreshold: 2,
  isPaused: false,
};

test("does not open below the failure threshold", () => {
  assert.equal(
    decideTransition({ ...defaults, consecutiveFailures: 2 }),
    "NONE",
  );
});

test("opens exactly at the failure threshold", () => {
  assert.equal(
    decideTransition({ ...defaults, consecutiveFailures: 3 }),
    "OPEN",
  );
});

test("opens above the failure threshold", () => {
  assert.equal(
    decideTransition({ ...defaults, consecutiveFailures: 4 }),
    "OPEN",
  );
});

test("increments failures instead of opening a second active incident", () => {
  assert.equal(
    decideTransition({
      ...defaults,
      hasActiveIncident: true,
      consecutiveFailures: 4,
    }),
    "INCREMENT",
  );
});

test("does not resolve below the recovery threshold", () => {
  assert.equal(
    decideTransition({
      ...defaults,
      hasActiveIncident: true,
      consecutiveSuccesses: 1,
    }),
    "NONE",
  );
});

test("resolves exactly at the recovery threshold", () => {
  assert.equal(
    decideTransition({
      ...defaults,
      hasActiveIncident: true,
      consecutiveSuccesses: 2,
    }),
    "RESOLVE",
  );
});

test("does not transition a paused monitor", () => {
  assert.equal(
    decideTransition({
      ...defaults,
      consecutiveFailures: 3,
      hasActiveIncident: true,
      consecutiveSuccesses: 2,
      isPaused: true,
    }),
    "NONE",
  );
});
