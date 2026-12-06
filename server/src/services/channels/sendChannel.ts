import type { AlertChannelType } from "../../models/alertChannel.model.js";
import type { NotificationMessage } from "../../utils/messageTemplates.js";
import type { DecryptedAlertChannelConfig } from "../../utils/alertChannelConfig.js";
import { ChannelDeliveryError } from "./channel.types.js";
import { discordChannel } from "./discord.channel.js";
import { emailChannel } from "./email.channel.js";
import { slackChannel } from "./slack.channel.js";
import { webhookChannel } from "./webhook.channel.js";

export async function sendChannel(
  type: AlertChannelType,
  payload: NotificationMessage,
  config: DecryptedAlertChannelConfig,
): Promise<void> {
  switch (type) {
    case "email":
      if (!("to" in config)) {
        throw new ChannelDeliveryError("Email configuration is invalid.");
      }
      return emailChannel.send(payload, config);
    case "slack":
      if (!("webhookUrl" in config)) {
        throw new ChannelDeliveryError("Slack configuration is invalid.");
      }
      return slackChannel.send(payload, config);
    case "discord":
      if (!("webhookUrl" in config)) {
        throw new ChannelDeliveryError("Discord configuration is invalid.");
      }
      return discordChannel.send(payload, config);
    case "webhook":
      if (!("url" in config)) {
        throw new ChannelDeliveryError("Webhook configuration is invalid.");
      }
      return webhookChannel.send(payload, config);
  }
}
