import { createWebhookSignature } from "../utils/signature.js";
import { postJson } from "./httpSender.js";
import type {
  ChannelSender,
  WebhookChannelConfig,
} from "../types/channel.types.js";
import type { NotificationMessage } from "../utils/messageTemplates.js";

export const webhookChannel: ChannelSender<WebhookChannelConfig> = {
  async send(payload: NotificationMessage, config: WebhookChannelConfig) {
    const rawBody = JSON.stringify({
      event: payload.event,
      incident: payload.incident,
      monitor: payload.monitor,
      ...(payload.ssl === undefined ? {} : { ssl: payload.ssl }),
      sentAt: payload.sentAt,
    });
    const headers: Record<string, string> = {};
    if (config.secret) {
      headers["X-PulseCheck-Signature"] = createWebhookSignature(
        rawBody,
        config.secret,
      );
      headers["X-PulseCheck-Event"] = payload.event;
    }
    await postJson(config.url, rawBody, headers);
  },
};
