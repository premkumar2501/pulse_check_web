import type { IncidentDocument } from "../models/incident.model.js";
import type { AlertEvent } from "../models/alertChannel.model.js";
import type { MonitorDocument } from "../models/monitor.model.js";

export interface NotificationMessage {
  event: AlertEvent | "test";
  subject: string;
  title: string;
  text: string;
  html: string;
  sentAt: string;
  link: string;
  monitor: {
    id: string;
    name: string;
    url: string;
  } | null;
  incident: {
    id: string;
    cause: string;
    startedAt: string;
    resolvedAt?: string;
    durationSec?: number;
  } | null;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds} sec`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`;
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.round((seconds % 3600) / 60);
  return minutes === 0 ? `${hours} hr` : `${hours} hr ${minutes} min`;
}

function formatStartTime(startedAt: Date): string {
  return `${startedAt.toUTCString()} (${startedAt.toISOString()})`;
}

function buildHtml(
  title: string,
  monitorName: string,
  monitorUrl: string,
  cause: string,
  startedAt: string,
  duration: string | undefined,
  link: string,
): string {
  const durationRow = duration
    ? `<p><strong>Duration:</strong> ${escapeHtml(duration)}</p>`
    : "";
  return [
    "<!doctype html><html><body>",
    `<h1>${escapeHtml(title)}</h1>`,
    `<p><strong>Monitor:</strong> ${escapeHtml(monitorName)}</p>`,
    `<p><strong>URL:</strong> ${escapeHtml(monitorUrl)}</p>`,
    `<p><strong>Cause:</strong> ${escapeHtml(cause)}</p>`,
    `<p><strong>Started:</strong> ${escapeHtml(startedAt)}</p>`,
    durationRow,
    `<p><a href="${escapeHtml(link)}">View monitor</a></p>`,
    "</body></html>",
  ].join("");
}

/**
 * Builds an escaped incident message without request credentials or bodies.
 */
export function buildIncidentMessage(
  incident: IncidentDocument,
  monitor: MonitorDocument,
  event: AlertEvent,
  appUrl: string,
  sentAt = new Date(),
): NotificationMessage {
  const monitorId = String(monitor._id);
  const monitorName = monitor.name;
  const link = `${appUrl.replace(/\/+$/, "")}/monitors/${encodeURIComponent(monitorId)}`;
  const startedAt = formatStartTime(incident.startedAt);
  const duration =
    event === "incident_resolved" &&
    incident.durationSec !== undefined &&
    incident.durationSec !== null
      ? formatDuration(incident.durationSec)
      : undefined;
  const title =
    event === "incident_opened"
      ? `[DOWN] ${monitorName} is down`
      : `[RESOLVED] ${monitorName} is back up${duration ? ` (${duration} outage)` : ""}`;
  const text = [
    title,
    `Monitor: ${monitorName}`,
    `URL: ${monitor.url}`,
    `Cause: ${incident.cause}`,
    `Started: ${startedAt}`,
    ...(duration ? [`Duration: ${duration}`] : []),
    `View monitor: ${link}`,
  ].join("\n");

  return {
    event,
    subject: title,
    title,
    text,
    html: buildHtml(
      title,
      monitorName,
      monitor.url,
      incident.cause,
      startedAt,
      duration,
      link,
    ),
    sentAt: sentAt.toISOString(),
    link,
    monitor: { id: monitorId, name: monitorName, url: monitor.url },
    incident: {
      id: String(incident._id),
      cause: incident.cause,
      startedAt: incident.startedAt.toISOString(),
      ...(incident.resolvedAt
        ? { resolvedAt: incident.resolvedAt.toISOString() }
        : {}),
      ...(incident.durationSec === undefined || incident.durationSec === null
        ? {}
        : { durationSec: incident.durationSec }),
    },
  };
}

/**
 * Builds a clearly labeled test notification without inventing an incident.
 */
export function buildTestMessage(
  appUrl: string,
  sentAt = new Date(),
): NotificationMessage {
  const title = "[TEST] PulseCheck alert channel test";
  const link = appUrl.replace(/\/+$/, "");
  const text = `${title}\nThis is a test notification from PulseCheck.\nView PulseCheck: ${link}`;
  return {
    event: "test",
    subject: title,
    title,
    text,
    html: [
      "<!doctype html><html><body>",
      `<h1>${escapeHtml(title)}</h1>`,
      "<p>This is a test notification from PulseCheck.</p>",
      `<p><a href="${escapeHtml(link)}">View PulseCheck</a></p>`,
      "</body></html>",
    ].join(""),
    sentAt: sentAt.toISOString(),
    link,
    monitor: null,
    incident: null,
  };
}
