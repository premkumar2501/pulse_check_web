import type {
  OverallStatus,
  PublicDayStatus,
} from "./statusPagesApi";

const reservedSlugs = new Set([
  "admin",
  "api",
  "app",
  "login",
  "register",
  "status",
  "www",
  "public",
  "static",
  "assets",
  "support",
  "docs",
  "help",
  "blog",
]);

export function isValidStatusSlug(slug: string): boolean {
  return (
    slug.length >= 3 &&
    slug.length <= 40 &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) &&
    !reservedSlugs.has(slug)
  );
}

export function formatRelativeTime(
  value: string | Date,
  now = Date.now(),
): string {
  const timestamp = value instanceof Date ? value.getTime() : Date.parse(value);
  if (!Number.isFinite(timestamp)) return "time unavailable";
  const seconds = Math.round((timestamp - now) / 1000);
  if (Math.abs(seconds) < 30) return "just now";

  const units: Array<[number, Intl.RelativeTimeFormatUnit]> = [
    [60 * 60 * 24, "day"],
    [60 * 60, "hour"],
    [60, "minute"],
  ];
  const [unitSeconds, unit] =
    units.find(([size]) => Math.abs(seconds) >= size) ?? [1, "second"];
  const amount = Math.round(seconds / unitSeconds);
  return new Intl.RelativeTimeFormat(undefined, { numeric: "auto" }).format(
    amount,
    unit,
  );
}

export function formatDuration(durationSec: number): string {
  const seconds = Math.max(0, Math.floor(durationSec));
  if (seconds < 60) return "less than a minute";
  if (seconds < 60 * 60) {
    const minutes = Math.floor(seconds / 60);
    return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  }
  if (seconds < 60 * 60 * 24) {
    const hours = Math.floor(seconds / (60 * 60));
    const minutes = Math.floor((seconds % (60 * 60)) / 60);
    return minutes === 0
      ? `${hours} ${hours === 1 ? "hour" : "hours"}`
      : `${hours}h ${minutes}m`;
  }
  const days = Math.floor(seconds / (60 * 60 * 24));
  const hours = Math.floor((seconds % (60 * 60 * 24)) / (60 * 60));
  return hours === 0
    ? `${days} ${days === 1 ? "day" : "days"}`
    : `${days}d ${hours}h`;
}

export interface BannerConfig {
  label: string;
  icon: string;
  className: string;
}

const bannerConfigs: Record<OverallStatus, BannerConfig> = {
  operational: {
    label: "All systems operational",
    icon: "✓",
    className: "status-banner-operational",
  },
  degraded: {
    label: "Degraded performance",
    icon: "!",
    className: "status-banner-warning",
  },
  partial_outage: {
    label: "Partial outage",
    icon: "!",
    className: "status-banner-danger",
  },
  major_outage: {
    label: "Major outage",
    icon: "×",
    className: "status-banner-danger",
  },
  under_maintenance: {
    label: "Under maintenance",
    icon: "◷",
    className: "status-banner-neutral",
  },
  no_data: {
    label: "No data yet",
    icon: "—",
    className: "status-banner-neutral",
  },
};

export function getBannerConfig(status: OverallStatus): BannerConfig {
  return bannerConfigs[status];
}

export interface DaySegmentStyle {
  className: string;
  label: string;
}

const dayStyles: Record<PublicDayStatus, DaySegmentStyle> = {
  operational: {
    className: "status-day-operational",
    label: "Operational",
  },
  degraded: {
    className: "status-day-degraded",
    label: "Degraded",
  },
  outage: {
    className: "status-day-outage",
    label: "Outage",
  },
  no_data: {
    className: "status-day-no-data",
    label: "No data",
  },
};

export function getDaySegmentStyle(status: PublicDayStatus): DaySegmentStyle {
  return dayStyles[status];
}

export function buildUptimeTextAlternative(
  days: ReadonlyArray<{ status: PublicDayStatus }>,
  uptimePct: number | null,
): string {
  const span = days.length;
  if (span === 0 || (uptimePct === null && days.every((day) => day.status === "no_data"))) {
    return `Last ${span} ${span === 1 ? "day" : "days"}: no data`;
  }
  const outages = days.filter((day) => day.status === "outage").length;
  const degraded = days.filter((day) => day.status === "degraded").length;
  const details = [
    outages > 0 ? `${outages} ${outages === 1 ? "day" : "days"} with outages` : "",
    degraded > 0 ? `${degraded} degraded ${degraded === 1 ? "day" : "days"}` : "",
  ].filter(Boolean);
  const uptime = uptimePct === null ? "no data" : `${uptimePct.toFixed(1)}% uptime`;
  return `Last ${span} ${span === 1 ? "day" : "days"}: ${uptime}${details.length ? `, ${details.join(", ")}` : ""}`;
}

function parseHexColor(color: string): [number, number, number] | null {
  if (!/^#[\da-f]{6}$/i.test(color)) return null;
  return [
    Number.parseInt(color.slice(1, 3), 16),
    Number.parseInt(color.slice(3, 5), 16),
    Number.parseInt(color.slice(5, 7), 16),
  ];
}

function linearize(channel: number): number {
  const normalized = channel / 255;
  return normalized <= 0.04045
    ? normalized / 12.92
    : ((normalized + 0.055) / 1.055) ** 2.4;
}

export function getContrastRatioOnWhite(color: string): number {
  const rgb = parseHexColor(color);
  if (!rgb) return 0;
  const luminance =
    0.2126 * linearize(rgb[0]) +
    0.7152 * linearize(rgb[1]) +
    0.0722 * linearize(rgb[2]);
  return 1.05 / (luminance + 0.05);
}

export function hasReadableBrandColor(color: string): boolean {
  return getContrastRatioOnWhite(color) >= 4.5;
}

export function getAccessibleBrandColor(color: string): string {
  const rgb = parseHexColor(color);
  if (!rgb) return "#1D4ED8";
  if (hasReadableBrandColor(color)) return color;

  let factor = 0.9;
  while (factor > 0) {
    const darkened = `#${rgb
      .map((channel) =>
        Math.round(channel * factor)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")}`;
    if (hasReadableBrandColor(darkened)) return darkened;
    factor -= 0.05;
  }
  return "#1D4ED8";
}

export function formatLocalDay(date: string, locale?: string): string {
  const [year, month, day] = date.split("-").map(Number);
  if (!year || !month || !day) return date;
  return new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(year, month - 1, day));
}

export function formatIncidentDay(value: string, locale?: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : new Intl.DateTimeFormat(locale, {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
      }).format(date);
}
