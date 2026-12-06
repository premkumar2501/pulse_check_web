import { Types } from "mongoose";
import { env } from "../config/env.js";
import { AlertChannel, type AlertChannelType } from "../models/alertChannel.model.js";
import { AlertLog } from "../models/alertLog.model.js";
import { Monitor } from "../models/monitor.model.js";
import type { MonitorDocument } from "../models/monitor.model.js";
import type { CreateAlertChannelInput, UpdateAlertChannelInput } from "../validators/alertChannel.schema.js";
import {
  parseAlertChannelConfigUpdate,
} from "../validators/alertChannel.schema.js";
import { HttpError } from "../utils/httpError.js";
import { enforceInMemoryRateLimit } from "../utils/inMemoryRateLimiter.js";
import {
  decryptAlertChannelConfig,
  encryptAlertChannelConfig,
  maskAlertChannelConfig,
} from "../utils/alertChannelConfig.js";
import { assertSafeUrl } from "../utils/ssrf.js";
import { encrypt } from "../utils/crypto.js";
import { buildTestMessage } from "../utils/messageTemplates.js";
import { sendChannel } from "./channels/sendChannel.js";

const configSelect = "+config.webhookUrl +config.url +config.secret";

export interface AlertChannelQuery {
  page: number;
  limit: number;
  type?: AlertChannelType | undefined;
  isActive?: boolean | undefined;
}

export interface AlertLogQuery {
  page: number;
  limit: number;
  event?: "incident_opened" | "incident_resolved" | "test" | undefined;
  status?: "sent" | "failed" | "skipped" | undefined;
}

interface PublicAlertChannel {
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

function assertObjectId(id: string, field: string): Types.ObjectId {
  if (!Types.ObjectId.isValid(id)) {
    throw new HttpError(400, `${field} must be a valid ObjectId.`);
  }
  return new Types.ObjectId(id);
}

function toPublicChannel(channel: {
  _id: Types.ObjectId;
  name: string;
  type: AlertChannelType;
  config: import("../models/alertChannel.model.js").StoredAlertChannelConfig;
  events: string[];
  cooldownMin: number;
  isActive: boolean;
  lastUsedAt?: Date | null;
  lastStatus?: "sent" | "failed" | null;
  lastError?: string | null;
  createdAt: Date;
  updatedAt: Date;
}): PublicAlertChannel {
  return {
    _id: String(channel._id),
    name: channel.name,
    type: channel.type,
    config: maskAlertChannelConfig(channel.type, channel.config),
    events: channel.events,
    cooldownMin: channel.cooldownMin,
    isActive: channel.isActive,
    ...(channel.lastUsedAt ? { lastUsedAt: channel.lastUsedAt } : {}),
    ...(channel.lastStatus ? { lastStatus: channel.lastStatus } : {}),
    ...(channel.lastError ? { lastError: channel.lastError } : {}),
    createdAt: channel.createdAt,
    updatedAt: channel.updatedAt,
  };
}

async function validateChannelDestination(
  input: CreateAlertChannelInput,
): Promise<void> {
  switch (input.type) {
    case "email":
      return;
    case "slack":
    case "discord":
      await assertSafeUrl(input.config.webhookUrl);
      return;
    case "webhook":
      await assertSafeUrl(input.config.url);
      return;
  }
}

/**
 * Creates an owned alert channel after validating and encrypting its secrets.
 */
export async function createAlertChannel(
  ownerId: string,
  input: CreateAlertChannelInput,
): Promise<PublicAlertChannel> {
  const owner = assertObjectId(ownerId, "User ID");
  await validateChannelDestination(input);

  const count = await AlertChannel.countDocuments({ owner });
  if (count >= 10) {
    throw new HttpError(403, "A user can have at most 10 alert channels.");
  }

  const channel = await AlertChannel.create({
    owner,
    name: input.name,
    type: input.type,
    config: encryptAlertChannelConfig(input.type, input.config),
    events: input.events,
    cooldownMin: input.cooldownMin,
    isActive: input.isActive,
  });
  return toPublicChannel(channel);
}

/**
 * Lists alert channels owned by a user, returning masked secrets only.
 */
export async function listAlertChannels(
  ownerId: string,
  query: AlertChannelQuery,
): Promise<{ items: PublicAlertChannel[]; total: number; page: number; limit: number }> {
  const owner = assertObjectId(ownerId, "User ID");
  const filter = {
    owner,
    ...(query.type ? { type: query.type } : {}),
    ...(query.isActive === undefined ? {} : { isActive: query.isActive }),
  };
  const [channels, total] = await Promise.all([
    AlertChannel.find(filter)
      .select(configSelect)
      .sort({ createdAt: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    AlertChannel.countDocuments(filter),
  ]);
  return {
    items: channels.map(toPublicChannel),
    total,
    page: query.page,
    limit: query.limit,
  };
}

/**
 * Returns a channel only when it belongs to the supplied user.
 */
export async function getAlertChannel(
  ownerId: string,
  channelId: string,
): Promise<PublicAlertChannel> {
  const owner = assertObjectId(ownerId, "User ID");
  const _id = assertObjectId(channelId, "Alert channel ID");
  const channel = await AlertChannel.findOne({ _id, owner })
    .select(configSelect)
    .lean();
  if (!channel) throw new HttpError(404, "Alert channel not found.");
  return toPublicChannel(channel);
}

async function updateChannelConfig(
  ownerId: Types.ObjectId,
  channelId: Types.ObjectId,
  type: AlertChannelType,
  config: Record<string, unknown>,
): Promise<void> {
  const parsed = parseAlertChannelConfigUpdate(type, config);
  const channel = await AlertChannel.findOne({ _id: channelId, owner: ownerId })
    .select(configSelect)
    .exec();
  if (!channel) throw new HttpError(404, "Alert channel not found.");

  if (type === "email") {
    const to = parsed.to ?? channel.config.to;
    if (to === undefined) throw new Error("Stored channel recipient is missing.");
    channel.config = { to };
  } else if (type === "slack" || type === "discord") {
    if (parsed.webhookUrl) {
      await assertSafeUrl(parsed.webhookUrl);
    }
    const webhookUrl = parsed.webhookUrl
      ? encrypt(parsed.webhookUrl)
      : channel.config.webhookUrl;
    if (webhookUrl === undefined) throw new Error("Stored webhook URL is missing.");
    channel.config = { webhookUrl };
  } else {
    if (parsed.url) await assertSafeUrl(parsed.url);
    const url = parsed.url ? encrypt(parsed.url) : channel.config.url;
    if (url === undefined) throw new Error("Stored webhook URL is missing.");
    channel.config = {
      url,
      ...(parsed.secret !== undefined
        ? parsed.secret
          ? { secret: encrypt(parsed.secret) }
          : {}
        : channel.config.secret
          ? { secret: channel.config.secret }
          : {}),
    };
  }

  await channel.save();
}

/**
 * Partially updates an owned channel without changing its channel type.
 */
export async function updateAlertChannel(
  ownerId: string,
  channelId: string,
  input: UpdateAlertChannelInput,
): Promise<PublicAlertChannel> {
  const owner = assertObjectId(ownerId, "User ID");
  const _id = assertObjectId(channelId, "Alert channel ID");
  const channel = await AlertChannel.findOne({ _id, owner }).select(configSelect);
  if (!channel) throw new HttpError(404, "Alert channel not found.");

  if (input.config) {
    await updateChannelConfig(owner, _id, channel.type, input.config);
  }
  if (input.name !== undefined) channel.name = input.name;
  if (input.events !== undefined) channel.events = input.events;
  if (input.cooldownMin !== undefined) channel.cooldownMin = input.cooldownMin;
  if (input.isActive !== undefined) channel.isActive = input.isActive;
  await channel.save();

  return getAlertChannel(ownerId, channelId);
}

/**
 * Deletes a channel and removes its reference from all of the owner's monitors.
 */
export async function deleteAlertChannel(
  ownerId: string,
  channelId: string,
): Promise<void> {
  const owner = assertObjectId(ownerId, "User ID");
  const _id = assertObjectId(channelId, "Alert channel ID");
  const deleted = await AlertChannel.findOneAndDelete({ _id, owner });
  if (!deleted) throw new HttpError(404, "Alert channel not found.");
  await Monitor.updateMany({ owner }, { $pull: { alertChannels: _id } });
}

function shortDeliveryError(error: unknown): string {
  if (error instanceof Error && error.name === "ChannelDeliveryError") {
    return error.message.slice(0, 200);
  }
  return "Notification delivery failed.";
}

/**
 * Sends a synchronous test notification and records its result.
 */
export async function testAlertChannel(
  ownerId: string,
  channelId: string,
): Promise<{ status: "sent" }> {
  const owner = assertObjectId(ownerId, "User ID");
  const _id = assertObjectId(channelId, "Alert channel ID");
  const channel = await AlertChannel.findOne({ _id, owner })
    .select(configSelect)
    .exec();
  if (!channel) throw new HttpError(404, "Alert channel not found.");

  enforceInMemoryRateLimit(String(owner), 5, 60_000);
  const payload = buildTestMessage(env.APP_URL);

  try {
    await sendChannel(
      channel.type,
      payload,
      decryptAlertChannelConfig(channel.type, channel.config),
    );
  } catch (error: unknown) {
    const reason = shortDeliveryError(error);
    await AlertLog.create({
      owner,
      channel: _id,
      event: "test",
      status: "failed",
      reason,
      attempts: 1,
    });
    channel.lastUsedAt = new Date();
    channel.lastStatus = "failed";
    channel.lastError = reason;
    await channel.save();
    throw new HttpError(502, reason);
  }

  await AlertLog.create({
    owner,
    channel: _id,
    event: "test",
    status: "sent",
    attempts: 1,
  });
  channel.lastUsedAt = new Date();
  channel.lastStatus = "sent";
  channel.set("lastError", undefined);
  await channel.save();
  return { status: "sent" };
}

/**
 * Lists logs for an owned channel with optional event and status filters.
 */
export async function listAlertChannelLogs(
  ownerId: string,
  channelId: string,
  query: AlertLogQuery,
): Promise<{ items: unknown[]; total: number; page: number; limit: number }> {
  const owner = assertObjectId(ownerId, "User ID");
  const channel = assertObjectId(channelId, "Alert channel ID");
  const exists = await AlertChannel.exists({ _id: channel, owner });
  if (!exists) throw new HttpError(404, "Alert channel not found.");

  const filter = {
    owner,
    channel,
    ...(query.event ? { event: query.event } : {}),
    ...(query.status ? { status: query.status } : {}),
  };
  const [items, total] = await Promise.all([
    AlertLog.find(filter)
      .sort({ sentAt: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    AlertLog.countDocuments(filter),
  ]);
  return { items, total, page: query.page, limit: query.limit };
}

/**
 * Replaces a monitor's alert channels after verifying every channel is owned.
 */
export async function setMonitorAlertChannels(
  ownerId: string,
  monitorId: string,
  channelIds: string[],
): Promise<Pick<MonitorDocument, "_id" | "alertChannels">> {
  const owner = assertObjectId(ownerId, "User ID");
  const _monitorId = assertObjectId(monitorId, "Monitor ID");
  const ids = channelIds.map((id) => assertObjectId(id, "Alert channel ID"));
  const ownedCount = await AlertChannel.countDocuments({
    _id: { $in: ids },
    owner,
  });
  if (ownedCount !== ids.length) {
    throw new HttpError(404, "One or more alert channels were not found.");
  }

  const monitor = await Monitor.findOneAndUpdate(
    { _id: _monitorId, owner },
    { $set: { alertChannels: ids } },
    { new: true, projection: { _id: 1, alertChannels: 1 } },
  );
  if (!monitor) throw new HttpError(404, "Monitor not found.");
  return { _id: monitor._id, alertChannels: monitor.alertChannels };
}

