import { createHash } from "node:crypto";
import { AlertChannel } from "../models/alertChannel.model.js";
import { notificationQueue } from "../queues/notification.queue.js";
import { isEventSubscribed } from "../utils/notification-policy.js";
import type { AlertEvent } from "../models/alertChannel.model.js";
import type { IncidentDocument } from "../models/incident.model.js";
import type { MonitorDocument } from "../models/monitor.model.js";
import type { NotificationJobData } from "../queues/notification.queue.js";
import type { SslNotificationEvent } from "../utils/messageTemplates.js";
import { Monitor } from "../models/monitor.model.js";

async function enqueueIncidentNotifications(
  incident: IncidentDocument,
  monitor: MonitorDocument,
  event: AlertEvent,
): Promise<void> {
  try {
    const channelIds = monitor.alertChannels.map((channelId) =>
      String(channelId),
    );
    if (channelIds.length === 0) return;

    const channels = await AlertChannel.find({
      _id: { $in: channelIds },
      owner: monitor.owner,
      isActive: true,
    })
      .select("_id events")
      .lean();

    for (const channel of channels) {
      if (!isEventSubscribed(channel.events, event)) continue;
      const data: NotificationJobData = {
        channelId: String(channel._id),
        incidentId: String(incident._id),
        monitorId: String(monitor._id),
        event,
      };
      const jobId = `${event}-${data.channelId}-${data.incidentId}`;
      let timeout: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          notificationQueue.add("deliver-alert", data, { jobId }),
          new Promise<never>((_resolve, reject) => {
            timeout = setTimeout(
              () => reject(new Error("Notification enqueue timed out.")),
              5000,
            );
          }),
        ]);
      } catch (error: unknown) {
        console.error(
          JSON.stringify({
            event: "notification_enqueue_failed",
            channelId: data.channelId,
            incidentId: data.incidentId,
            errorName: error instanceof Error ? error.name : "UnknownError",
          }),
        );
      } finally {
        if (timeout !== undefined) clearTimeout(timeout);
      }
    }
  } catch (error: unknown) {
    console.error(
      JSON.stringify({
        event: "notification_enqueue_failed",
        monitorId: String(monitor._id),
        incidentId: String(incident._id),
        errorName: error instanceof Error ? error.name : "UnknownError",
      }),
    );
  }
}

/** Enqueues subscribed incident-open notifications without blocking incident creation. */
export async function notifyIncidentOpened(
  incident: IncidentDocument,
  monitor: MonitorDocument,
): Promise<void> {
  await enqueueIncidentNotifications(incident, monitor, "incident_opened");
}

/** Enqueues subscribed incident-resolution notifications without blocking recovery. */
export async function notifyIncidentResolved(
  incident: IncidentDocument,
  monitor: MonitorDocument,
): Promise<void> {
  await enqueueIncidentNotifications(incident, monitor, "incident_resolved");
}

/** Enqueues an SSL notification for active attached channels subscribed to incident_opened, without including certificate data in the job. */
export async function enqueueSslNotifications(
  monitorId: string,
  event: SslNotificationEvent,
  threshold: number | null,
): Promise<void> {
  try {
    const monitor = await Monitor.findById(monitorId)
      .select("owner alertChannels ssl.fingerprint256")
      .exec();
    if (!monitor || monitor.alertChannels.length === 0) return;
    const channels = await AlertChannel.find({
      _id: { $in: monitor.alertChannels },
      owner: monitor.owner,
      isActive: true,
    })
      .select("_id events")
      .lean();
    const dedupeSuffix = event === "ssl_expiring" ? String(threshold ?? "none") : "expired";
    const dedupeKey = `ssl:${monitorId}:${monitor.ssl.fingerprint256 ?? "unknown"}:${event}:${dedupeSuffix}`;
    const jobSuffix = createHash("sha256").update(dedupeKey).digest("hex");
    for (const channel of channels) {
      if (!isEventSubscribed(channel.events, "incident_opened")) continue;
      const data: NotificationJobData = {
        channelId: String(channel._id),
        monitorId,
        event,
        dedupeKey,
      };
      try {
        await notificationQueue.add("deliver-alert", data, {
          jobId: `ssl-${String(channel._id)}-${jobSuffix}`,
        });
      } catch (error: unknown) {
        console.error(JSON.stringify({
          event: "ssl_notification_enqueue_failed",
          channelId: String(channel._id),
          monitorId,
          notificationEvent: event,
          errorName: error instanceof Error ? error.name : "UnknownError",
        }));
      }
    }
  } catch (error: unknown) {
    console.error(JSON.stringify({
      event: "ssl_notification_enqueue_failed",
      monitorId,
      notificationEvent: event,
      errorName: error instanceof Error ? error.name : "UnknownError",
    }));
  }
}
