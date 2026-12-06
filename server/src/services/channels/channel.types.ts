import type { NotificationMessage } from "../../utils/messageTemplates.js";

export interface EmailChannelConfig {
  to: string;
}

export interface SlackChannelConfig {
  webhookUrl: string;
}

export interface DiscordChannelConfig {
  webhookUrl: string;
}

export interface WebhookChannelConfig {
  url: string;
  secret?: string;
}

export interface ChannelSender<Config> {
  send(payload: NotificationMessage, config: Config): Promise<void>;
}

export class ChannelDeliveryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ChannelDeliveryError";
  }
}
