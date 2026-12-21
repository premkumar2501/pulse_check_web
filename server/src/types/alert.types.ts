import { AlertChannelType } from "../models/alertChannel.model";

export interface AlertChannelQuery {
  page: number;
  limit: number;
  type?: AlertChannelType | undefined;
  isActive?: boolean | undefined;
}

export interface AlertLogQuery {
  page: number;
  limit: number;
  event?: "incident_opened" | "incident_resolved" | "ssl_expiring" | "ssl_expired" | "test" | undefined;
  status?: "sent" | "failed" | "skipped" | undefined;
}

export interface PublicAlertChannel {
  _id: string;
  name: string;
  type: AlertChannelType;
  config: Record<string, string>;
  events: string[];
  cooldownMin: number;
  isActive: boolean;
  lastUsedAt?: Date | null;
  lastStatus?: "sent" | "failed" | null;
  lastError?: string | null;
  createdAt: Date;
  updatedAt: Date;
}
