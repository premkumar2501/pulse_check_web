export type ComponentStatus =
  | "operational"
  | "degraded"
  | "down"
  | "paused"
  | "maintenance"
  | "unknown";
export type OverallStatus =
  | "operational"
  | "degraded"
  | "partial_outage"
  | "major_outage"
  | "under_maintenance"
  | "no_data";
export type PublicDayStatus =
  | "operational"
  | "degraded"
  | "outage"
  | "no_data";

export const DAY_OPERATIONAL_THRESHOLD = 99.9;
export const DAY_DEGRADED_THRESHOLD = 95;

export interface PublicDayInput {
  date: string;
  uptimePct: number | null;
}

export interface PublicComponentInput {
  componentId: string;
  displayName: string;
  group?: string;
  monitorStatus: string;
  isPaused: boolean;
  totalChecks: number;
  successChecks: number;
  days: readonly PublicDayInput[];
}

export interface PublicIncidentInput {
  componentId: string;
  componentName: string;
  status: "open" | "acknowledged";
  startedAt: Date;
}

export interface PublicResolvedIncidentInput {
  componentName: string;
  startedAt: Date;
  resolvedAt: Date;
  durationSec: number;
}

export interface PublicScheduledMaintenanceInput {
  title: string;
  componentNames: readonly string[];
  startsAt: Date;
  endsAt: Date;
  status: "upcoming" | "active";
}

export interface PublicStatusBuildInput {
  page: {
    title: string;
    description?: string;
    brandColor: string;
    showUptimeDays: 30 | 60 | 90;
  };
  components: readonly PublicComponentInput[];
  activeIncidents: readonly PublicIncidentInput[];
  recentIncidents: readonly PublicResolvedIncidentInput[];
  scheduledMaintenance?: readonly PublicScheduledMaintenanceInput[];
  generatedAt: Date;
}

export interface PublicStatusPayload {
  page: {
    title: string;
    description?: string;
    brandColor: string;
  };
  overallStatus: OverallStatus;
  components: {
    id: string;
    name: string;
    group?: string;
    status: ComponentStatus;
    uptimePct: number | null;
    days: {
      date: string;
      uptimePct: number | null;
      status: PublicDayStatus;
    }[];
  }[];
  activeIncidents: {
    id: string;
    componentName: string;
    title: string;
    status: "investigating" | "monitoring";
    startedAt: string;
  }[];
  recentIncidents: {
    componentName: string;
    startedAt: string;
    resolvedAt: string;
    durationSec: number;
  }[];
  scheduledMaintenance: {
    title: string;
    componentNames: string[];
    startsAt: string;
    endsAt: string;
    status: "upcoming" | "active";
  }[];
  generatedAt: string;
}

function roundToOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Maps the monitor's internal operational state to the public component enum. */
export function deriveComponentStatus(
  status: string,
  isPaused: boolean,
): ComponentStatus {
  if (isPaused || status === "paused") return "paused";
  if (status === "maintenance") return "maintenance";
  if (status === "up") return "operational";
  if (status === "degraded") return "degraded";
  if (status === "down") return "down";
  return "unknown";
}

/** Derives the page state while excluding paused and maintenance components. */
export function deriveOverallStatus(
  statuses: readonly ComponentStatus[],
): OverallStatus {
  const active = statuses.filter(
    (status) => status !== "paused" && status !== "maintenance",
  );
  if (active.length === 0) {
    return statuses.includes("maintenance")
      ? "under_maintenance"
      : "no_data";
  }
  const downCount = active.filter((status) => status === "down").length;
  if (downCount === active.length) return "major_outage";
  if (downCount > 0) return "partial_outage";
  if (active.includes("degraded")) return "degraded";
  if (active.every((status) => status === "operational")) return "operational";
  return "no_data";
}

/** Converts uptime to the public daily status thresholds. */
export function derivePublicDayStatus(
  uptimePct: number | null,
): PublicDayStatus {
  if (uptimePct === null) return "no_data";
  if (uptimePct >= DAY_OPERATIONAL_THRESHOLD) return "operational";
  if (uptimePct >= DAY_DEGRADED_THRESHOLD) return "degraded";
  return "outage";
}

function utcDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function publicDays(
  days: readonly PublicDayInput[],
  count: 30 | 60 | 90,
  now: Date,
): PublicStatusPayload["components"][number]["days"] {
  const byDate = new Map(days.map((day) => [day.date, day.uptimePct]));
  const today = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  return Array.from({ length: count }, (_, index) => {
    const offset = count - index - 1;
    const date = new Date(today.getTime() - offset * 24 * 60 * 60 * 1000);
    const dateString = utcDate(date);
    const uptimePct = byDate.get(dateString) ?? null;
    return {
      date: dateString,
      uptimePct,
      status: derivePublicDayStatus(uptimePct),
    };
  });
}

/**
 * Builds an explicit allow-list public payload; no input documents are spread.
 */
export function buildPublicStatusPayload(
  input: PublicStatusBuildInput,
): PublicStatusPayload {
  const components = input.components.map((component) => {
    const status = deriveComponentStatus(
      component.monitorStatus,
      component.isPaused,
    );
    const result: PublicStatusPayload["components"][number] = {
      id: component.componentId,
      name: component.displayName,
      status,
      uptimePct:
        component.totalChecks === 0
          ? null
          : roundToOneDecimal(
              (component.successChecks / component.totalChecks) * 100,
            ),
      days: publicDays(
        component.days,
        input.page.showUptimeDays,
        input.generatedAt,
      ),
    };
    if (component.group !== undefined) result.group = component.group;
    return result;
  });

  const payload: PublicStatusPayload = {
    page: {
      title: input.page.title,
      brandColor: input.page.brandColor,
    },
    overallStatus: deriveOverallStatus(
      components.map((component) => component.status),
    ),
    components,
    activeIncidents: input.activeIncidents.map((incident) => ({
      id: `${incident.componentId}-${incident.startedAt.getTime()}`,
      componentName: incident.componentName,
      title: `${incident.componentName} is experiencing issues`,
      status: incident.status === "acknowledged" ? "monitoring" : "investigating",
      startedAt: incident.startedAt.toISOString(),
    })),
    recentIncidents: input.recentIncidents.map((incident) => ({
      componentName: incident.componentName,
      startedAt: incident.startedAt.toISOString(),
      resolvedAt: incident.resolvedAt.toISOString(),
      durationSec: incident.durationSec,
    })),
    scheduledMaintenance: (input.scheduledMaintenance ?? []).map(
      (maintenance) => ({
        title: maintenance.title,
        componentNames: [...maintenance.componentNames],
        startsAt: maintenance.startsAt.toISOString(),
        endsAt: maintenance.endsAt.toISOString(),
        status: maintenance.status,
      }),
    ),
    generatedAt: input.generatedAt.toISOString(),
  };
  if (input.page.description !== undefined) {
    payload.page.description = input.page.description;
  }
  return payload;
}
