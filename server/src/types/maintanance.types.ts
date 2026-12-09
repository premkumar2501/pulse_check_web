import { Types } from "mongoose";

export interface MaintenanceCacheEntry {
  expiresAt: number;
  inMaintenance: boolean;
}

export interface PopulatedMonitor {
  _id: Types.ObjectId;
  name: string;
}

export interface WindowViewSource {
  _id: Types.ObjectId;
  title: string;
  description?: string | null;
  monitors: (PopulatedMonitor | null)[];
  startsAt: Date;
  endsAt: Date;
  suppressAlerts: boolean;
  endedEarlyAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface MaintenanceTickResult {
  success: boolean;
  activeWindows: number;
  activatedMonitors: number;
  endedWindows: number;
  resetMonitors: number;
  queuedChecks: number;
}
