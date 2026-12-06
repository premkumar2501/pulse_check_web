export type NotificationEvent = "incident_opened" | "incident_resolved";
export type AlertEvent = NotificationEvent;

export function isEventSubscribed(
  subscribedEvents: readonly AlertEvent[],
  event: NotificationEvent,
): boolean {
  return subscribedEvents.includes(event);
}

export function wasResolvedAnnounced(hasOpenedAlert: boolean): boolean {
  return hasOpenedAlert;
}

export function isWithinCooldown(
  lastSentAt: Date | null,
  cooldownMin: number,
  now: Date,
): boolean {
  if (!lastSentAt || cooldownMin <= 0) return false;
  return now.getTime() - lastSentAt.getTime() < cooldownMin * 60 * 1000;
}
