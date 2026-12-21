import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildPublicStatusPayload,
  deriveComponentStatus,
  deriveOverallStatus,
  derivePublicDayStatus,
} from "../utils/statusPage.js";

test("daily and overall status derivation follows configured thresholds", () => {
  assert.equal(derivePublicDayStatus(null), "no_data");
  assert.equal(derivePublicDayStatus(99.9), "operational");
  assert.equal(derivePublicDayStatus(95), "degraded");
  assert.equal(derivePublicDayStatus(94.9), "outage");
  assert.equal(deriveComponentStatus("pending", false), "unknown");
  assert.equal(deriveComponentStatus("up", true), "paused");
  assert.equal(deriveComponentStatus("maintenance", false), "maintenance");
  assert.equal(deriveOverallStatus(["operational", "paused"]), "operational");
  assert.equal(deriveOverallStatus(["maintenance", "down"]), "major_outage");
  assert.equal(
    deriveOverallStatus(["maintenance", "paused"]),
    "under_maintenance",
  );
  assert.equal(deriveOverallStatus(["maintenance"]), "under_maintenance");
  assert.equal(deriveOverallStatus(["down", "down"]), "major_outage");
  assert.equal(
    deriveOverallStatus(["down", "operational"]),
    "partial_outage",
  );
  assert.equal(deriveOverallStatus(["paused"]), "no_data");
  assert.equal(deriveOverallStatus([]), "no_data");
});

test("public payload is allow-listed and emits exactly the requested day count", () => {
  const generatedAt = new Date("2025-03-03T08:30:00.000Z");
  const component = {
    componentId: "public-component-id",
    displayName: "Payments",
    monitorStatus: "up",
    isPaused: false,
    totalChecks: 5,
    successChecks: 5,
    days: [{ date: "2025-03-03", uptimePct: 100 }],
    monitorId: "64f123456789012345678901",
    url: "https://internal.example.test/private",
    error: "INTERNAL_STACK_TRACE_SHOULD_NOT_APPEAR",
    ssl: {
      issuer: "PRIVATE_SSL_ISSUER_SHOULD_NOT_APPEAR",
      fingerprint256: "PRIVATE_SSL_FINGERPRINT_SHOULD_NOT_APPEAR",
      validTo: "PRIVATE_SSL_EXPIRY_SHOULD_NOT_APPEAR",
    },
  };
  const page = {
    title: "Status",
    brandColor: "#2563EB",
    showUptimeDays: 30 as const,
    monitorUrl: "https://internal.example.test",
  };
  const scheduledMaintenance = {
    title: "Database maintenance",
    componentNames: ["Payments"],
    startsAt: new Date("2025-03-04T08:00:00.000Z"),
    endsAt: new Date("2025-03-04T09:00:00.000Z"),
    status: "upcoming" as const,
    monitorId: "private-monitor-id-should-not-appear",
    url: "https://internal.example.test/private",
    description: "PRIVATE_MAINTENANCE_DESCRIPTION",
  };
  const poisonedIncident = {
    componentId: "public-component-id",
    componentName: "Payments",
    status: "open" as const,
    startedAt: new Date("2025-03-03T08:00:00.000Z"),
    error: "INTERNAL_INCIDENT_TEXT_SHOULD_NOT_APPEAR",
    incidentId: "internal-incident-id-should-not-appear",
    timeline: [{ message: "private incident note" }],
  };
  const payload = buildPublicStatusPayload({
    page,
    components: [component],
    activeIncidents: [poisonedIncident],
    recentIncidents: [],
    scheduledMaintenance: [scheduledMaintenance],
    generatedAt,
  });
  const serialized = JSON.stringify(payload);
  assert.equal(payload.components[0]?.days.length, 30);
  assert.equal(payload.components[0]?.days[0]?.date, "2025-02-02");
  assert.equal(payload.components[0]?.days[29]?.date, "2025-03-03");
  assert.equal(payload.activeIncidents[0]?.title, "Payments is experiencing issues");
  assert.equal(serialized.includes("internal.example.test"), false);
  assert.equal(serialized.includes(component.monitorId), false);
  assert.equal(serialized.includes("INTERNAL_STACK_TRACE_SHOULD_NOT_APPEAR"), false);
  assert.equal(serialized.includes("PRIVATE_SSL_ISSUER_SHOULD_NOT_APPEAR"), false);
  assert.equal(serialized.includes("PRIVATE_SSL_FINGERPRINT_SHOULD_NOT_APPEAR"), false);
  assert.equal(serialized.includes("PRIVATE_SSL_EXPIRY_SHOULD_NOT_APPEAR"), false);
  assert.equal(serialized.includes("INTERNAL_INCIDENT_TEXT_SHOULD_NOT_APPEAR"), false);
  assert.equal(serialized.includes("internal-incident-id-should-not-appear"), false);
  assert.equal(serialized.includes("private incident note"), false);
  assert.deepEqual(payload.scheduledMaintenance, [
    {
      title: "Database maintenance",
      componentNames: ["Payments"],
      startsAt: "2025-03-04T08:00:00.000Z",
      endsAt: "2025-03-04T09:00:00.000Z",
      status: "upcoming",
    },
  ]);
  assert.equal(serialized.includes("private-monitor-id-should-not-appear"), false);
  assert.equal(serialized.includes("PRIVATE_MAINTENANCE_DESCRIPTION"), false);
});
