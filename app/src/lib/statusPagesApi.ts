import { ApiError, apiClient } from "./apiClient";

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

export interface StatusPageComponentInput {
  monitor: string;
  displayName: string;
  order: number;
  group?: string;
}

export interface StatusPageInput {
  slug: string;
  title: string;
  description?: string;
  brandColor: string;
  isPublic: boolean;
  showUptimeDays: 30 | 60 | 90;
  components: StatusPageComponentInput[];
}

export type StatusPageUpdateInput = Partial<StatusPageInput>;

export interface StatusPageListItem {
  id: string;
  slug: string;
  title: string;
  brandColor: string;
  isPublic: boolean;
  showUptimeDays: 30 | 60 | 90;
  componentsCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface StatusPage extends Omit<StatusPageListItem, "componentsCount"> {
  description?: string;
  components: Array<{
    id: string;
    monitorId: string;
    monitorName: string;
    displayName: string;
    order: number;
    group?: string;
  }>;
}

export interface PublicStatusPayload {
  page: {
    title: string;
    description?: string;
    brandColor: string;
  };
  overallStatus: OverallStatus;
  components: Array<{
    id: string;
    name: string;
    group?: string;
    status: ComponentStatus;
    uptimePct: number | null;
    days: Array<{
      date: string;
      uptimePct: number | null;
      status: PublicDayStatus;
    }>;
  }>;
  scheduledMaintenance: Array<{
    title: string;
    componentNames: string[];
    startsAt: string;
    endsAt: string;
    status: "upcoming" | "active";
  }>;
  activeIncidents: Array<{
    id: string;
    componentName: string;
    title: string;
    status: "investigating" | "monitoring";
    startedAt: string;
  }>;
  recentIncidents: Array<{
    componentName: string;
    startedAt: string;
    resolvedAt: string;
    durationSec: number;
  }>;
  generatedAt: string;
}

interface ApiEnvelope<T> {
  status: "success" | "error";
  message?: string;
  data?: T;
  errors?: Array<{ field: string; message: string }>;
}

const apiBaseUrl = (
  import.meta.env.VITE_API_URL ?? "http://localhost:3000/api"
).replace(/\/+$/, "");

export const statusPagesApi = {
  list: () => apiClient.get<StatusPageListItem[]>("/status-pages"),
  get: (id: string) =>
    apiClient.get<StatusPage>(`/status-pages/${encodeURIComponent(id)}`),
  create: (input: StatusPageInput) =>
    apiClient.post<StatusPage>("/status-pages", input),
  update: (id: string, input: StatusPageUpdateInput) =>
    apiClient.patch<StatusPage>(
      `/status-pages/${encodeURIComponent(id)}`,
      input,
    ),
  remove: (id: string) =>
    apiClient.delete<null>(`/status-pages/${encodeURIComponent(id)}`),
  slugAvailable: (slug: string) =>
    apiClient.get<{ available: boolean }>(
      `/status-pages/slug-available?slug=${encodeURIComponent(slug)}`,
    ),
  async getPublic(slug: string, signal?: AbortSignal): Promise<PublicStatusPayload> {
    const response = await fetch(
      `${apiBaseUrl}/public/status/${encodeURIComponent(slug)}`,
      {
        method: "GET",
        credentials: "omit",
        cache: "no-cache",
        signal,
        headers: { Accept: "application/json" },
      },
    );

    let envelope: ApiEnvelope<PublicStatusPayload> | undefined;
    if (response.status !== 304) {
      try {
        envelope = (await response.json()) as ApiEnvelope<PublicStatusPayload>;
      } catch {
        throw new ApiError(
          "The status service returned an invalid response.",
          response.status,
        );
      }
    }

    if (!response.ok || envelope?.status === "error") {
      throw new ApiError(
        envelope?.message ?? `Request failed (${response.status}).`,
        response.status,
        envelope?.errors,
      );
    }
    if (!envelope?.data) {
      throw new ApiError("The status service returned no page data.", response.status);
    }
    return envelope.data;
  },
};
