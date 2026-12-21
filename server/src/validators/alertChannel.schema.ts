import { z } from "zod";
import { alertEventValues, type AlertChannelType } from "../models/alertChannel.model.js";

const eventSchema = z.enum(alertEventValues);
const emailConfigSchema = z
  .object({ to: z.string().email() })
  .strict();
const webhookUrlConfigSchema = z
  .object({ webhookUrl: z.string().url() })
  .strict();
const genericWebhookConfigSchema = z
  .object({
    url: z.string().url(),
    secret: z.string().max(2048).optional(),
  })
  .strict();

const commonFields = {
  name: z.string().trim().min(1).max(80),
  events: z.array(eventSchema).default([...alertEventValues]),
  cooldownMin: z.number().int().min(0).max(1440).default(10),
  isActive: z.boolean().default(true),
};

export const createAlertChannelSchema = z.discriminatedUnion("type", [
  z
    .object({
      ...commonFields,
      type: z.literal("email"),
      config: emailConfigSchema,
    })
    .strict(),
  z
    .object({
      ...commonFields,
      type: z.literal("slack"),
      config: webhookUrlConfigSchema,
    })
    .strict(),
  z
    .object({
      ...commonFields,
      type: z.literal("discord"),
      config: webhookUrlConfigSchema,
    })
    .strict(),
  z
    .object({
      ...commonFields,
      type: z.literal("webhook"),
      config: genericWebhookConfigSchema,
    })
    .strict(),
]);

export const updateAlertChannelSchema = z
  .object({
    name: commonFields.name.optional(),
    events: z.array(eventSchema).optional(),
    cooldownMin: z.number().int().min(0).max(1440).optional(),
    isActive: z.boolean().optional(),
    config: z.record(z.string(), z.unknown()).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one alert channel field must be provided.",
  });

const emailConfigUpdateSchema = emailConfigSchema.partial().strict();
const webhookUrlConfigUpdateSchema = webhookUrlConfigSchema.partial().strict();
const genericWebhookConfigUpdateSchema =
  genericWebhookConfigSchema.partial().strict();

export interface AlertChannelConfigUpdate {
  to?: string;
  webhookUrl?: string;
  url?: string;
  secret?: string;
}

export function parseAlertChannelConfigUpdate(
  type: AlertChannelType,
  config: Record<string, unknown>,
): AlertChannelConfigUpdate {
  switch (type) {
    case "email": {
      const parsed = emailConfigUpdateSchema.parse(config);
      return parsed.to === undefined ? {} : { to: parsed.to };
    }
    case "slack":
    case "discord": {
      const parsed = webhookUrlConfigUpdateSchema.parse(config);
      return parsed.webhookUrl === undefined
        ? {}
        : { webhookUrl: parsed.webhookUrl };
    }
    case "webhook": {
      const parsed = genericWebhookConfigUpdateSchema.parse(config);
      return {
        ...(parsed.url === undefined ? {} : { url: parsed.url }),
        ...(parsed.secret === undefined ? {} : { secret: parsed.secret }),
      };
    }
  }
}

export const listAlertChannelsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(10),
    type: z.enum(["email", "slack", "discord", "webhook"]).optional(),
    isActive: z
      .enum(["true", "false"])
      .transform((value) => value === "true")
      .optional(),
  })
  .strict();

export const alertChannelIdParamSchema = z
  .object({ id: z.string().regex(/^[\da-f]{24}$/i) })
  .strict();

export const alertChannelLogsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(10),
    event: z.enum(["incident_opened", "incident_resolved", "ssl_expiring", "ssl_expired", "test"]).optional(),
    status: z.enum(["sent", "failed", "skipped"]).optional(),
  })
  .strict();

export const monitorAlertChannelsParamSchema = z
  .object({ monitorId: z.string().regex(/^[\da-f]{24}$/i) })
  .strict();

export const setMonitorAlertChannelsSchema = z
  .object({
    channelIds: z
      .array(z.string().regex(/^[\da-f]{24}$/i))
      .max(10)
      .refine((ids) => new Set(ids).size === ids.length, {
        message: "Alert channel IDs must be unique.",
      }),
  })
  .strict();

export type CreateAlertChannelInput = z.infer<
  typeof createAlertChannelSchema
>;
export type UpdateAlertChannelInput = z.infer<
  typeof updateAlertChannelSchema
>;
