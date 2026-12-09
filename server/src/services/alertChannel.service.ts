import { Types } from "mongoose";
import { env } from "../config/env.js";
import {
  AlertChannel,
  type AlertChannelType,
} from "../models/alertChannel.model.js";
import { AlertLog } from "../models/alertLog.model.js";
import { Monitor } from "../models/monitor.model.js";
import type { MonitorDocument } from "../models/monitor.model.js";
import type {
  CreateAlertChannelInput,
  UpdateAlertChannelInput,
} from "../validators/alertChannel.schema.js";
import { parseAlertChannelConfigUpdate } from "../validators/alertChannel.schema.js";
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
import { sendChannel } from "../channels/sendChannel.js";
import {
  AlertChannelQuery,
  AlertLogQuery,
  PublicAlertChannel,
} from "../types/alert.types.js";

const configSelect = "+config.webhookUrl +config.url +config.secret";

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
async function createAlertChannel(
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
async function listAlertChannels(
  ownerId: Types.ObjectId,
  query: AlertChannelQuery,
): Promise<{
  items: PublicAlertChannel[];
  total: number;
  page: number;
  limit: number;
}> {
  const filter = {
    ownerId,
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
async function getAlertChannel(
  ownerId: Types.ObjectId,
  channelId: Types.ObjectId,
): Promise<PublicAlertChannel> {
  const channel = await AlertChannel.findOne({ _id: channelId, owner: ownerId })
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
    if (to === undefined)
      throw new Error("Stored channel recipient is missing.");
    channel.config = { to };
  } else if (type === "slack" || type === "discord") {
    if (parsed.webhookUrl) {
      await assertSafeUrl(parsed.webhookUrl);
    }
    const webhookUrl = parsed.webhookUrl
      ? encrypt(parsed.webhookUrl)
      : channel.config.webhookUrl;
    if (webhookUrl === undefined)
      throw new Error("Stored webhook URL is missing.");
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
async function updateAlertChannel(
  ownerId: Types.ObjectId,
  channelId: Types.ObjectId,
  input: UpdateAlertChannelInput,
): Promise<PublicAlertChannel> {
  const channel = await AlertChannel.findOne({
    _id: channelId,
    owner: ownerId,
  }).select(configSelect);
  if (!channel) throw new HttpError(404, "Alert channel not found.");

  if (input.config) {
    await updateChannelConfig(ownerId, channelId, channel.type, input.config);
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
async function deleteAlertChannel(
  ownerId: Types.ObjectId,
  channelId: Types.ObjectId,
): Promise<void> {
  const deleted = await AlertChannel.findOneAndDelete({
    _id: channelId,
    owner: ownerId,
  });
  if (!deleted) throw new HttpError(404, "Alert channel not found.");
  await Monitor.updateMany(
    { owner: ownerId },
    { $pull: { alertChannels: channelId } },
  );
}

function shortDeliveryError(error: unknown): string {
  if (error instanceof Error && error.name === "ChannelDeliveryError") {
    return error.message.slice(0, 200);
  }
  return "Notification delivery failed.";
}

async function alertLogCreate(
  ownerId: Types.ObjectId,
  channelId: Types.ObjectId,
  status: "failed" | "sent",
  reason?: string,
) {
  await AlertLog.create({
    owner: ownerId,
    channel: channelId,
    event: "test",
    status,
    ...(reason ? { reason } : {}),
    attempts: 1,
  });
}

/**
 * Sends a synchronous test notification and records its result.
 */
async function testAlertChannel(
  ownerId: Types.ObjectId,
  channelId: Types.ObjectId,
): Promise<{ status: "sent" }> {
  const channel = await AlertChannel.findOne({ _id: channelId, owner: ownerId })
    .select(configSelect)
    .exec();
  if (!channel) throw new HttpError(404, "Alert channel not found.");

  enforceInMemoryRateLimit(String(ownerId), 5, 60_000);
  const payload = buildTestMessage(env.APP_URL);

  try {
    await sendChannel(
      channel.type,
      payload,
      decryptAlertChannelConfig(channel.type, channel.config),
    );
  } catch (error: unknown) {
    const reason = shortDeliveryError(error);
    await alertLogCreate(ownerId, channelId, "failed", reason);
    channel.lastUsedAt = new Date();
    channel.lastStatus = "failed";
    channel.lastError = reason;
    await channel.save();
    throw new HttpError(502, reason);
  }
  await alertLogCreate(ownerId, channelId, "sent");
  channel.lastUsedAt = new Date();
  channel.lastStatus = "sent";
  channel.set("lastError", undefined);
  await channel.save();
  return { status: "sent" };
}

/**
 * Lists logs for an owned channel with optional event and status filters.
 */
async function listAlertChannelLogs(
  ownerId: Types.ObjectId,
  channelId: Types.ObjectId,
  query: AlertLogQuery,
): Promise<{ items: unknown[]; total: number; page: number; limit: number }> {
  const exists = await AlertChannel.exists({ _id: channelId, owner: ownerId });
  if (!exists) throw new HttpError(404, "Alert channel not found.");

  const filter = {
    owner: ownerId,
    channel: channelId,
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
async function setMonitorAlertChannels(
  ownerId: Types.ObjectId,
  monitorId: Types.ObjectId,
  channelIds: string[],
): Promise<Pick<MonitorDocument, "_id" | "alertChannels">> {
  const ids = channelIds.map((id) => assertObjectId(id, "Alert channel ID"));
  const ownedCount = await AlertChannel.countDocuments({
    _id: { $in: ids },
    owner: ownerId,
  });
  if (ownedCount !== ids.length) {
    throw new HttpError(404, "One or more alert channels were not found.");
  }

  const monitor = await Monitor.findOneAndUpdate(
    { _id: monitorId, owner: ownerId },
    { $set: { alertChannels: ids } },
    { new: true, projection: { _id: 1, alertChannels: 1 } },
  );
  if (!monitor) throw new HttpError(404, "Monitor not found.");
  return { _id: monitor._id, alertChannels: monitor.alertChannels };
}

export default {
  createAlertChannel,
  listAlertChannels,
  getAlertChannel,
  updateAlertChannel,
  deleteAlertChannel,
  testAlertChannel,
  listAlertChannelLogs,
  setMonitorAlertChannels,
};
