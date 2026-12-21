import type {
  MaintenanceWindowStatus,
} from "./maintenanceWindowsApi";

export type EditableMaintenanceField =
  | "title"
  | "description"
  | "monitors"
  | "startsAt"
  | "endsAt"
  | "suppressAlerts";

export interface WindowFormValues {
  title: string;
  description: string;
  monitors: string[];
  startsAt: string;
  endsAt: string;
  suppressAlerts: boolean;
}

export type WindowFormErrors = Partial<Record<keyof WindowFormValues, string>>;

const MAX_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

function isMoreThanOneYearAhead(start: number, now: number): boolean {
  const limit = new Date(now);
  limit.setUTCFullYear(limit.getUTCFullYear() + 1);
  return start > limit.getTime();
}

/** Converts a datetime-local control value, interpreted in the browser timezone, to UTC ISO. */
export function localDateTimeToUtcIso(value: string): string {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) {
    throw new Error("Enter a valid local date and time.");
  }
  if (utcIsoToLocalDateTime(date.toISOString()) !== value) {
    throw new Error("This local time does not exist because the clocks change. Choose another time.");
  }
  return date.toISOString();
}

/** Converts a UTC ISO instant into the local value expected by datetime-local. */
export function utcIsoToLocalDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function localTimeZoneLabel(now = new Date()): string {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const offset = -now.getTimezoneOffset();
  const sign = offset >= 0 ? "+" : "-";
  const hours = String(Math.floor(Math.abs(offset) / 60)).padStart(2, "0");
  const minutes = String(Math.abs(offset) % 60).padStart(2, "0");
  return `${zone} (UTC${sign}${Number(hours)}:${minutes})`;
}

export function formatWindowDuration(start: string | Date, end: string | Date): string {
  const ms = Math.max(0, new Date(end).getTime() - new Date(start).getTime());
  const minutes = Math.floor(ms / 60_000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const remaining = minutes % 60;
  const parts: string[] = [];
  if (days) parts.push(`${days} d`);
  if (hours) parts.push(`${hours} h`);
  if (remaining || parts.length === 0) parts.push(`${remaining} min`);
  return parts.join(" ");
}

export function formatCountdown(endsAt: string | Date, now = Date.now()): string {
  const remaining = Math.max(0, new Date(endsAt).getTime() - now);
  const minutes = Math.ceil(remaining / 60_000);
  if (minutes < 60) return `Ends in ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `Ends in ${hours} h${rest ? ` ${rest} min` : ""}`;
}

export function validateMaintenanceWindow(
  values: WindowFormValues,
  now = Date.now(),
): WindowFormErrors {
  const errors: WindowFormErrors = {};
  if (!values.title.trim()) errors.title = "Enter a title.";
  else if (values.title.trim().length > 100) errors.title = "Use 100 characters or fewer.";
  if (values.description.length > 500) errors.description = "Use 500 characters or fewer.";
  if (!values.monitors.length) errors.monitors = "Select at least one monitor.";
  if (values.monitors.length > 50) errors.monitors = "Select no more than 50 monitors.";
  const start = new Date(values.startsAt).getTime();
  const end = new Date(values.endsAt).getTime();
  if (!Number.isFinite(start)) errors.startsAt = "Enter a valid start time.";
  if (!Number.isFinite(end)) errors.endsAt = "Enter a valid end time.";
  if (Number.isFinite(start)) {
    try { localDateTimeToUtcIso(values.startsAt); }
    catch (error: unknown) { errors.startsAt = error instanceof Error ? error.message : "Choose a valid local time."; }
  }
  if (Number.isFinite(end)) {
    try { localDateTimeToUtcIso(values.endsAt); }
    catch (error: unknown) { errors.endsAt = error instanceof Error ? error.message : "Choose a valid local time."; }
  }
  if (Number.isFinite(start) && Number.isFinite(end)) {
    if (end <= start) errors.endsAt = "End time must be after start time.";
    else if (end - start > MAX_WINDOW_MS) errors.endsAt = "A window cannot exceed 7 days.";
    if (isMoreThanOneYearAhead(start, now)) errors.startsAt = "Start time cannot be more than 1 year ahead.";
    if (end <= now) errors.endsAt = "A new window cannot end in the past.";
  }
  return errors;
}

export function editableFieldsForStatus(
  status: MaintenanceWindowStatus | "new",
): ReadonlySet<EditableMaintenanceField> {
  if (status === "new" || status === "upcoming") {
    return new Set(["title", "description", "monitors", "startsAt", "endsAt", "suppressAlerts"]);
  }
  if (status === "active") return new Set(["title", "description", "endsAt"]);
  return new Set();
}

export function intervalsOverlap(
  firstStart: string | Date,
  firstEnd: string | Date,
  secondStart: string | Date,
  secondEnd: string | Date,
): boolean {
  return new Date(firstStart).getTime() < new Date(secondEnd).getTime() &&
    new Date(secondStart).getTime() < new Date(firstEnd).getTime();
}
