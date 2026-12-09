import { AlertChannel } from "../models/alertChannel.model.js";
import { notificationQueue } from "../queues/notification.queue.js";
import { isEventSubscribed } from "../utils/notification-policy.js";
import type { AlertEvent } from "../models/alertChannel.model.js";
import type { IncidentDocument } from "../models/incident.model.js";
import type { MonitorDocument } from "../models/monitor.model.js";
import type { NotificationJobData } from "../queues/notification.queue.js";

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
