import type {
  AlertChannelType,
  StoredAlertChannelConfig,
} from "../models/alertChannel.model.js";
import type {
  DiscordChannelConfig,
  EmailChannelConfig,
  SlackChannelConfig,
  WebhookChannelConfig,
} from "../services/channels/channel.types.js";
import { decrypt, encrypt } from "./crypto.js";
import { maskSecret, maskWebhookUrl } from "./secretMasking.js";

export type DecryptedAlertChannelConfig =
  | EmailChannelConfig
  | SlackChannelConfig
  | DiscordChannelConfig
  | WebhookChannelConfig;

export interface AlertChannelConfigInput {
  to?: string | undefined;
  webhookUrl?: string | undefined;
  url?: string | undefined;
  secret?: string | undefined;
}

function requiredValue(value: string | undefined, field: string): string {
  if (value === undefined) {
    throw new Error(`Stored alert channel is missing ${field}.`);
  }
  return value;
}

export function encryptAlertChannelConfig(
  type: AlertChannelType,
  input: AlertChannelConfigInput,
): StoredAlertChannelConfig {
  switch (type) {
    case "email":
      return { to: requiredValue(input.to, "email recipient") };
    case "slack":
    case "discord":
      return {
        webhookUrl: encrypt(requiredValue(input.webhookUrl, "webhook URL")),
      };
    case "webhook":
      return {
        url: encrypt(requiredValue(input.url, "webhook URL")),
        ...(input.secret ? { secret: encrypt(input.secret) } : {}),
      };
  }
}

export function decryptAlertChannelConfig(
  type: AlertChannelType,
  stored: StoredAlertChannelConfig,
): DecryptedAlertChannelConfig {
  switch (type) {
    case "email":
      return { to: requiredValue(stored.to, "email recipient") };
    case "slack":
      return {
        webhookUrl: decrypt(requiredValue(stored.webhookUrl, "webhook URL")),
      };
    case "discord":
      return {
        webhookUrl: decrypt(requiredValue(stored.webhookUrl, "webhook URL")),
      };
    case "webhook":
      return {
        url: decrypt(requiredValue(stored.url, "webhook URL")),
        ...(stored.secret ? { secret: decrypt(stored.secret) } : {}),
      };
  }
}

export function maskAlertChannelConfig(
  type: AlertChannelType,
  stored: StoredAlertChannelConfig,
): Record<string, string> {
  switch (type) {
    case "email":
      return { to: requiredValue(stored.to, "email recipient") };
    case "slack":
    case "discord":
      return {
        webhookUrl: maskWebhookUrl(
          decrypt(requiredValue(stored.webhookUrl, "webhook URL")),
        ),
      };
    case "webhook":
      return {
        url: maskWebhookUrl(decrypt(requiredValue(stored.url, "webhook URL"))),
        ...(stored.secret
          ? {
              secret: maskSecret(
                decrypt(requiredValue(stored.secret, "webhook secret")),
              ),
            }
          : {}),
      };
  }
}
