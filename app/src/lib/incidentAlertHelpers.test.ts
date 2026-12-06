import assert from "node:assert/strict";
import test from "node:test";
import {
  buildUpdateChannelInput,
  formatIncidentDuration,
  getCauseLabel,
  getLogReasonLabel,
  validateChannelDraft,
  type ChannelFormDraft,
} from "./incidentAlertHelpers.ts";
import type { AlertChannel } from "./alertChannelsApi.ts";

test("incident duration and cause labels are readable", () => {
  assert.equal(formatIncidentDuration(720), "12 min");
  assert.equal(formatIncidentDuration(3900), "1 h 5 min");
  assert.equal(formatIncidentDuration(24, true), "24s");
  assert.equal(getCauseLabel("TIMEOUT"), "Timed out");
  assert.equal(getCauseLabel("HTTP 503"), "Server error (503)");
  assert.equal(getCauseLabel("unexpected internal text"), "Unknown error");
});

test("alert log reasons map known skip causes and preserve unknown reasons", () => {
  assert.equal(getLogReasonLabel("cooldown"), "Skipped: cooldown");
  assert.equal(getLogReasonLabel("channel_inactive"), "Skipped: channel inactive");
  assert.equal(getLogReasonLabel("channel inactive or missing"), "Skipped: channel inactive");
  assert.equal(getLogReasonLabel("provider busy"), "provider busy");
});

test("channel validation checks common fields and HTTPS destinations", () => {
  const draft: ChannelFormDraft = {
    type: "slack",
    name: "Alerts",
    events: [],
    cooldownMin: "1441",
    isActive: true,
    webhookUrl: "http://example.test/hook",
    replaceWebhookUrl: true,
  };
  const errors = validateChannelDraft(draft);
  assert.ok(errors.events);
  assert.ok(errors.cooldownMin);
  assert.ok(errors.webhookUrl);
});

test("editing unchanged masked secrets omits config from the PATCH body", () => {
  const existing: AlertChannel = {
    _id: "channel-id",
    name: "Ops",
    type: "webhook",
    config: { url: "https://example.test/****", secret: "****" },
    events: ["incident_opened"],
    cooldownMin: 10,
    isActive: true,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
  };
  const draft: ChannelFormDraft = {
    type: "webhook",
    name: "Ops",
    events: ["incident_opened"],
    cooldownMin: "10",
    isActive: true,
    url: "",
    replaceUrl: false,
    secret: "",
    replaceSecret: false,
  };
  assert.equal("config" in buildUpdateChannelInput(draft, existing), false);
});
