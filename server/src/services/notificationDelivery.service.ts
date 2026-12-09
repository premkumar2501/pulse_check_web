import { Types } from "mongoose";
import { env } from "../config/env.js";
import { AlertChannel } from "../models/alertChannel.model.js";
import { AlertLog } from "../models/alertLog.model.js";
import { Incident } from "../models/incident.model.js";
import { Monitor } from "../models/monitor.model.js";
import type { NotificationJobData } from "../queues/notification.queue.js";
import { decryptAlertChannelConfig } from "../utils/alertChannelConfig.js";
import { HttpError } from "../utils/httpError.js";
import { buildIncidentMessage } from "../utils/messageTemplates.js";
import {
  isEventSubscribed,
  isWithinCooldown,
  wasResolvedAnnounced,
} from "../utils/notification-policy.js";
import { sendChannel } from "../channels/sendChannel.js";
import { maintenanceService } from "../services";

const configSelect = "+config.webhookUrl +config.url +config.secret";

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
}

function shortDeliveryError(error: unknown): string {
  if (error instanceof Error && error.name === "ChannelDeliveryError") {
    return error.message.slice(0, 200);
  }
  return "Notification delivery failed.";
}

async function writeSkippedLog(
  owner: Types.ObjectId,
  channelId: Types.ObjectId,
  data: NotificationJobData,
  reason: string,
): Promise<void> {
  try {
    await AlertLog.create({
      owner,
      channel: channelId,
      monitor: new Types.ObjectId(data.monitorId),
      incident: new Types.ObjectId(data.incidentId),
      event: data.event,
      status: "skipped",
      reason,
      attempts: 0,
    });
  } catch (error: unknown) {
    if (!isDuplicateKeyError(error)) throw error;
  }
}

/**
 * Reloads current resources, applies delivery policies, and sends one alert.
 */
export async function deliverNotification(
  job: NotificationJobData,
  attemptsMade: number,
  maxAttempts: number,
): Promise<void> {
  if (
    !Types.ObjectId.isValid(job.channelId) ||
    !Types.ObjectId.isValid(job.incidentId) ||
    !Types.ObjectId.isValid(job.monitorId)
  ) {
    throw new HttpError(400, "Notification job contains an invalid ObjectId.");
  }

  const channelId = new Types.ObjectId(job.channelId);
  const [channel, incident, monitor] = await Promise.all([
    AlertChannel.findById(channelId).select(configSelect).exec(),
    Incident.findById(job.incidentId).exec(),
    Monitor.findById(job.monitorId).exec(),
  ]);
  const owner = channel?.owner ?? incident?.owner ?? monitor?.owner;

  if (!owner) {
    console.error(
      JSON.stringify({
        event: "notification_skip_unattributed",
        channelId: job.channelId,
        incidentId: job.incidentId,
      }),
    );
    return;
  }

  if (!channel) {
    await writeSkippedLog(owner, channelId, job, "channel inactive or missing");
    return;
  }
  if (!incident || !monitor) {
    await writeSkippedLog(
      channel.owner,
      channelId,
      job,
      "monitor or incident missing",
    );
    return;
  }
  if (
    !channel.owner.equals(incident.owner) ||
    !channel.owner.equals(monitor.owner)
  ) {
    await writeSkippedLog(
      channel.owner,
      channelId,
      job,
      "resource ownership mismatch",
    );
    return;
  }
  if (!channel.isActive) {
    await writeSkippedLog(channel.owner, channelId, job, "channel inactive");
    return;
  }
  if (!isEventSubscribed(channel.events, job.event)) {
    await writeSkippedLog(
      channel.owner,
      channelId,
      job,
      "event not subscribed",
    );
    return;
  }
  if (monitor.isPaused) {
    await writeSkippedLog(
      channel.owner,
      channelId,
      job,
      "monitor in maintenance",
    );
    return;
  }
  if (await maintenanceService.shouldSuppressMaintenanceAlerts(monitor._id)) {
    await writeSkippedLog(channel.owner, channelId, job, "maintenance");
    return;
  }

  const existingLog = await AlertLog.findOne({
    incident: incident._id,
    channel: channelId,
    event: job.event,
  })
    .select("status sentAt reason")
    .lean();
  if (existingLog) {
    if (existingLog.status === "sent" || existingLog.status === "failed") {
      channel.lastUsedAt = existingLog.sentAt;
      channel.lastStatus = existingLog.status;
      channel.set(
        "lastError",
        existingLog.status === "failed" ? existingLog.reason : undefined,
      );
      await channel.save();
    }
    return;
  }

  if (job.event === "incident_resolved") {
    const openedAlert = await AlertLog.exists({
      incident: incident._id,
      channel: channelId,
      event: "incident_opened",
      status: "sent",
    });
    if (!wasResolvedAnnounced(Boolean(openedAlert))) {
      await writeSkippedLog(
        channel.owner,
        channelId,
        job,
        "incident opened alert was not sent",
      );
      return;
    }
  } else {
    const lastSentOpened = await AlertLog.findOne({
      channel: channelId,
      monitor: monitor._id,
      event: "incident_opened",
      status: "sent",
    })
      .sort({ sentAt: -1 })
      .select("sentAt")
      .lean();
    if (
      isWithinCooldown(
        lastSentOpened?.sentAt ?? null,
        channel.cooldownMin,
        new Date(),
      )
    ) {
      await writeSkippedLog(channel.owner, channelId, job, "cooldown");
      return;
    }
  }

  try {
    const payload = buildIncidentMessage(
      incident,
      monitor,
      job.event,
      env.APP_URL,
    );
    await sendChannel(
      channel.type,
      payload,
      decryptAlertChannelConfig(channel.type, channel.config),
    );
  } catch (error: unknown) {
    const reason = shortDeliveryError(error);
    if (attemptsMade + 1 < maxAttempts) {
      throw new Error(reason);
    }

    try {
      await AlertLog.create({
        owner: channel.owner,
        channel: channelId,
        monitor: monitor._id,
        incident: incident._id,
        event: job.event,
        status: "failed",
        reason,
        attempts: attemptsMade + 1,
      });
    } catch (logError: unknown) {
      if (!isDuplicateKeyError(logError)) throw logError;
    }
    channel.lastUsedAt = new Date();
    channel.lastStatus = "failed";
    channel.lastError = reason;
    await channel.save();
    return;
  }

  try {
    await AlertLog.create({
      owner: channel.owner,
      channel: channelId,
      monitor: monitor._id,
      incident: incident._id,
      event: job.event,
      status: "sent",
      attempts: attemptsMade + 1,
    });
  } catch (error: unknown) {
    if (isDuplicateKeyError(error)) return;
    throw error;
  }
  channel.lastUsedAt = new Date();
  channel.lastStatus = "sent";
  channel.set("lastError", undefined);
  await channel.save();
}
