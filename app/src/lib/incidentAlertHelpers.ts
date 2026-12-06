import type {
  AlertChannel,
  AlertChannelType,
  AlertEvent,
  CreateAlertChannelInput,
  UpdateAlertChannelInput,
} from "./alertChannelsApi";
import type { IncidentStatus } from "./incidentApi";

export function formatIncidentDuration(
  seconds: number,
  live = false,
): string {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  if (live && safeSeconds < 60) return `${safeSeconds}s`;
  const minutes = Math.floor(safeSeconds / 60);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  if (days > 0) {
    const remainingHours = hours % 24;
    return remainingHours ? `${days} d ${remainingHours} h` : `${days} d`;
  }
  if (hours > 0) {
    const remainingMinutes = minutes % 60;
    return remainingMinutes
      ? `${hours} h ${remainingMinutes} min`
      : `${hours} h`;
  }
  if (minutes > 0) return `${minutes} min`;
  return live ? "Ongoing" : "less than a minute";
}

export function formatRelativeTime(
  value: string | Date | null | undefined,
  now = Date.now(),
): string {
  if (!value) return "—";
  const timestamp = value instanceof Date ? value.getTime() : Date.parse(value);
  if (!Number.isFinite(timestamp)) return "—";
  const deltaSeconds = Math.round((timestamp - now) / 1000);
  const absolute = Math.abs(deltaSeconds);
  const units: Array<[number, string]> = [
    [60 * 60 * 24 * 365, "year"],
    [60 * 60 * 24 * 30, "month"],
    [60 * 60 * 24, "day"],
    [60 * 60, "hour"],
    [60, "minute"],
  ];
  for (const [seconds, label] of units) {
    if (absolute >= seconds) {
      const count = Math.round(absolute / seconds);
      return deltaSeconds < 0
        ? `${count} ${label}${count === 1 ? "" : "s"} ago`
        : `in ${count} ${label}${count === 1 ? "" : "s"}`;
    }
  }
  return deltaSeconds < 0 ? `${absolute}s ago` : `in ${absolute}s`;
}

export function formatAbsoluteTime(value: string | null | undefined): string {
  if (!value) return "Time unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Time unavailable"
    : date.toLocaleString();
}

export function getIncidentStatusLabel(status: IncidentStatus): string {
  switch (status) {
    case "open":
      return "Open";
    case "acknowledged":
      return "Acknowledged";
    case "resolved":
      return "Resolved";
  }
}

export function getCauseLabel(cause: string): string {
  const normalized = cause.trim().toUpperCase();
  const labels: Record<string, string> = {
    TIMEOUT: "Timed out",
    DNS_FAILED: "DNS lookup failed",
    ENOTFOUND: "DNS lookup failed",
    ECONNREFUSED: "Connection refused",
    CONNECTION_REFUSED: "Connection refused",
    TLS_ERROR: "TLS/SSL error",
    UNSAFE_URL: "Blocked URL",
    UNKNOWN: "Unknown error",
    UNKNOWN_ERROR: "Unknown error",
    EXPECTEDSTATUS: "Unexpected HTTP status",
  };
  if (labels[normalized]) return labels[normalized];
  const httpStatus = /^HTTP\s+([1-5]\d{2})$/i.exec(cause.trim());
  if (httpStatus && Number(httpStatus[1]) >= 500) {
    return `Server error (${httpStatus[1]})`;
  }
  if (normalized.startsWith("HTTP ")) return "Unexpected HTTP status";
  if (normalized.includes("TIMEOUT")) return "Timed out";
  if (normalized.includes("DNS")) return "DNS lookup failed";
  if (normalized.includes("REFUSED")) return "Connection refused";
  if (normalized.includes("TLS") || normalized.includes("CERT")) {
    return "TLS/SSL error";
  }
  if (normalized.includes("UNSAFE") || normalized.includes("SSRF")) {
    return "Blocked URL";
  }
  return "Unknown error";
}

export function getLogReasonLabel(reason: string | null | undefined): string {
  if (!reason) return "No additional details";
  const normalized = reason.trim().toLowerCase().replace(/[\s-]+/g, "_");
  const labels: Record<string, string> = {
    cooldown: "Skipped: cooldown",
    skipped_cooldown: "Skipped: cooldown",
    channel_inactive: "Skipped: channel inactive",
    inactive_channel: "Skipped: channel inactive",
    channel_inactive_or_missing: "Skipped: channel inactive",
    event_not_subscribed: "Skipped: event not subscribed",
    no_alert_channels: "Skipped: no alert channels attached",
    monitor_in_maintenance: "Skipped: monitor paused",
    monitor_or_incident_missing: "Skipped: monitor or incident unavailable",
    incident_opened_alert_was_not_sent: "Skipped: opening alert was not sent",
    delivery_failed: "Delivery failed",
  };
  return labels[normalized] ?? reason;
}

export interface ChannelFormDraftBase {
  name: string;
  events: AlertEvent[];
  cooldownMin: string;
  isActive: boolean;
}

export type ChannelFormDraft =
  | (ChannelFormDraftBase & {
      type: "email";
      to: string;
    })
  | (ChannelFormDraftBase & {
      type: "slack" | "discord";
      webhookUrl: string;
      replaceWebhookUrl: boolean;
    })
  | (ChannelFormDraftBase & {
      type: "webhook";
      url: string;
      replaceUrl: boolean;
      secret: string;
      replaceSecret: boolean;
    });

export type ChannelFormErrors = Partial<
  Record<"name" | "events" | "cooldownMin" | "to" | "webhookUrl" | "url" | "secret", string>
>;

export function validateChannelDraft(draft: ChannelFormDraft): ChannelFormErrors {
  const errors: ChannelFormErrors = {};
  if (!draft.name.trim() || draft.name.trim().length > 80) {
    errors.name = "Name is required and must be 80 characters or fewer.";
  }
  if (draft.events.length === 0) {
    errors.events = "Select at least one incident event.";
  }
  const cooldown = Number(draft.cooldownMin);
  if (
    !Number.isInteger(cooldown) ||
    cooldown < 0 ||
    cooldown > 1440 ||
    draft.cooldownMin.trim() === ""
  ) {
    errors.cooldownMin = "Enter a whole number from 0 to 1440.";
  }
  if (draft.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.to.trim())) {
    errors.to = "Enter a valid email address.";
  }
  if (draft.type === "slack" || draft.type === "discord") {
    try {
      const url = new URL(draft.webhookUrl.trim());
      if (url.protocol !== "https:") throw new Error();
      if (draft.type === "slack" && url.hostname.toLowerCase() !== "hooks.slack.com") {
        errors.webhookUrl = "Use an HTTPS Slack webhook URL.";
      } else if (draft.type === "discord" && url.hostname.toLowerCase() !== "discord.com") {
        errors.webhookUrl = "Use an HTTPS Discord webhook URL.";
      } else if (draft.replaceWebhookUrl && !draft.webhookUrl.trim()) {
        errors.webhookUrl = "Enter a webhook URL.";
      }
    } catch {
      if (draft.replaceWebhookUrl || draft.webhookUrl.trim()) {
        errors.webhookUrl = "Enter a valid HTTPS webhook URL.";
      }
    }
  }
  if (draft.type === "webhook" && draft.replaceUrl) {
    try {
      const url = new URL(draft.url.trim());
      if (url.protocol !== "https:") throw new Error();
    } catch {
      errors.url = "Enter a valid HTTPS URL.";
    }
  }
  if (draft.type === "webhook" && draft.replaceSecret && draft.secret.length > 2048) {
    errors.secret = "Signing secret must be 2048 characters or fewer.";
  }
  return errors;
}

function baseInput(draft: ChannelFormDraft) {
  return {
    name: draft.name.trim(),
    events: draft.events,
    cooldownMin: Number(draft.cooldownMin),
    isActive: draft.isActive,
  };
}

export function buildCreateChannelInput(
  draft: ChannelFormDraft,
): CreateAlertChannelInput {
  const base = baseInput(draft);
  switch (draft.type) {
    case "email":
      return { ...base, type: "email", config: { to: draft.to.trim() } };
    case "slack":
    case "discord":
      return {
        ...base,
        type: draft.type,
        config: { webhookUrl: draft.webhookUrl.trim() },
      };
    case "webhook":
      return {
        ...base,
        type: "webhook",
        config: {
          url: draft.url.trim(),
          ...(draft.secret.trim() ? { secret: draft.secret } : {}),
        },
      };
  }
}

export function buildUpdateChannelInput(
  draft: ChannelFormDraft,
  existing: AlertChannel,
): UpdateAlertChannelInput {
  const update: UpdateAlertChannelInput = {
    name: draft.name.trim(),
    events: draft.events,
    cooldownMin: Number(draft.cooldownMin),
    isActive: draft.isActive,
  };
  switch (draft.type) {
    case "email": {
      const originalTo =
        "to" in existing.config ? existing.config.to : undefined;
      if (draft.to.trim() !== originalTo) {
        update.config = { to: draft.to.trim() };
      }
      break;
    }
    case "slack":
    case "discord":
      if (draft.replaceWebhookUrl && draft.webhookUrl.trim()) {
        update.config = { webhookUrl: draft.webhookUrl.trim() };
      }
      break;
    case "webhook": {
      const config: { url?: string; secret?: string } = {};
      if (draft.replaceUrl && draft.url.trim()) config.url = draft.url.trim();
      if (draft.replaceSecret) config.secret = draft.secret;
      if (Object.keys(config).length > 0) update.config = config;
      break;
    }
  }
  return update;
}

export function getChannelTypeLabel(type: AlertChannelType): string {
  switch (type) {
    case "email":
      return "Email";
    case "slack":
      return "Slack";
    case "discord":
      return "Discord";
    case "webhook":
      return "Webhook";
  }
}
