import { apiClient } from "./apiClient";

export type MaintenanceWindowStatus = "upcoming" | "active" | "completed";
export type MaintenanceWindowDateInput = string | Date;

export interface MaintenanceWindowMonitor {
  _id: string;
  name: string;
}

export interface MaintenanceWindow {
  _id: string;
  title: string;
  description?: string;
  monitors: MaintenanceWindowMonitor[];
  startsAt: string;
  endsAt: string;
  suppressAlerts: boolean;
  endedEarlyAt?: string;
  status: MaintenanceWindowStatus;
  createdAt: string;
  updatedAt: string;
}

export interface MaintenanceWindowInput {
  title: string;
  description?: string;
  monitors: string[];
  startsAt: MaintenanceWindowDateInput;
  endsAt: MaintenanceWindowDateInput;
  suppressAlerts?: boolean;
}

export type MaintenanceWindowUpdateInput = Partial<MaintenanceWindowInput>;

export interface MaintenanceWindowFilters {
  page?: number;
  limit?: number;
  status?: MaintenanceWindowStatus;
  monitorId?: string;
  from?: MaintenanceWindowDateInput;
  to?: MaintenanceWindowDateInput;
}

export interface MaintenanceWindowPageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface MaintenanceWindowPage {
  items: MaintenanceWindow[];
  meta: MaintenanceWindowPageMeta;
}

function getMetaNumber(
  meta: Record<string, unknown> | undefined,
  key: keyof MaintenanceWindowPageMeta,
  fallback: number,
): number {
  const value = meta?.[key];
  return typeof value === "number" ? value : fallback;
}

function toIsoString(value: MaintenanceWindowDateInput): string {
  return value instanceof Date ? value.toISOString() : value;
}

function maintenanceWindowPath(id: string): string {
  return `/maintenance-windows/${encodeURIComponent(id)}`;
}

function serializeInput<T extends MaintenanceWindowInput | MaintenanceWindowUpdateInput>(
  input: T,
): T {
  return {
    ...input,
    ...(input.startsAt !== undefined
      ? { startsAt: toIsoString(input.startsAt) }
      : {}),
    ...(input.endsAt !== undefined ? { endsAt: toIsoString(input.endsAt) } : {}),
  };
}

export const maintenanceWindowsApi = {
  async list(filters: MaintenanceWindowFilters = {}): Promise<MaintenanceWindowPage> {
    const page = filters.page ?? 1;
    const limit = filters.limit ?? 20;
    const params = new URLSearchParams({
      page: String(page),
      limit: String(limit),
    });
    if (filters.status) params.set("status", filters.status);
    if (filters.monitorId) params.set("monitorId", filters.monitorId);
    if (filters.from) params.set("from", toIsoString(filters.from));
    if (filters.to) params.set("to", toIsoString(filters.to));

    const result = await apiClient.getResult<MaintenanceWindow[]>(
      `/maintenance-windows?${params.toString()}`,
    );
    return {
      items: result.data,
      meta: {
        page: getMetaNumber(result.meta, "page", page),
        limit: getMetaNumber(result.meta, "limit", limit),
        total: getMetaNumber(result.meta, "total", result.data.length),
        totalPages: getMetaNumber(
          result.meta,
          "totalPages",
          result.data.length ? 1 : 0,
        ),
      },
    };
  },
  get: (id: string) =>
    apiClient.get<MaintenanceWindow>(maintenanceWindowPath(id)),
  create: (input: MaintenanceWindowInput) =>
    apiClient.post<MaintenanceWindow>(
      "/maintenance-windows",
      serializeInput(input),
    ),
  update: (id: string, input: MaintenanceWindowUpdateInput) =>
    apiClient.patch<MaintenanceWindow>(
      maintenanceWindowPath(id),
      serializeInput(input),
    ),
  endNow: (id: string) =>
    apiClient.post<MaintenanceWindow>(
      `${maintenanceWindowPath(id)}/end-now`,
    ),
  remove: (id: string, force = false) =>
    apiClient.delete<null>(
      `${maintenanceWindowPath(id)}${force ? "?force=true" : ""}`,
    ),
};
