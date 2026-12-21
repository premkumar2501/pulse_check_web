import { z } from "zod";

const monitorMethodSchema = z.enum([
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "HEAD",
]);

const monitorAssertionSchema = z
  .object({
    type: z.enum(["bodyContains", "jsonPath", "maxResponseMs", "header"]),
    target: z.string().optional(),
    operator: z.enum(["eq", "neq", "contains", "lt", "gt"]),
    value: z.unknown(),
  })
  .strict();

const sslWarnDaysSchema = z
  .array(z.union([z.literal(30), z.literal(14), z.literal(7), z.literal(3), z.literal(1)]))
  .refine((days) => new Set(days).size === days.length, {
    message: "SSL warning thresholds must be unique.",
  })
  .transform((days) => [...days].sort((left, right) => right - left));

const monitorFields = {
  name: z.string().trim().min(1).max(100),
  url: z.string().trim().url(),
  sslCheck: z.boolean().default(false),
  sslWarnDays: sslWarnDaysSchema.default([30, 14, 7, 3, 1]),
  method: monitorMethodSchema,
  headers: z.record(z.string(), z.string()),
  body: z.string(),
  intervalSec: z.union([
    z.literal(60),
    z.literal(300),
    z.literal(900),
    z.literal(1800),
  ]),
  timeoutMs: z.number().int().min(1000).max(30000),
  expectedStatus: z.array(z.number().int().min(100).max(599)),
  assertions: z.array(monitorAssertionSchema),
  failureThreshold: z.number().int().min(1).max(10),
  recoveryThreshold: z.number().int().min(1).max(10),
  retryBeforeFail: z.boolean(),
  tags: z.array(z.string().trim().toLowerCase().min(1)).max(10),
  alertChannels: z.array(z.string().regex(/^[\da-f]{24}$/i)),
};

export const createMonitorSchema = z
  .object(monitorFields)
  .partial({
    method: true,
    headers: true,
    body: true,
    intervalSec: true,
    timeoutMs: true,
    expectedStatus: true,
    assertions: true,
    failureThreshold: true,
    recoveryThreshold: true,
    retryBeforeFail: true,
    tags: true,
    alertChannels: true,
  })
  .strict()
  .superRefine((monitor, context) => {
    if (monitor.sslCheck && !monitor.url.toLowerCase().startsWith("https://")) {
      context.addIssue({
        code: "custom",
        path: ["sslCheck"],
        message: "SSL checking can only be enabled for HTTPS URLs.",
      });
    }
    if (monitor.body !== undefined && !["POST", "PUT", "PATCH"].includes(monitor.method ?? "GET")) {
      context.addIssue({
        code: "custom",
        path: ["body"],
        message: "A request body is only supported for POST, PUT, or PATCH.",
      });
    }
  });

export const updateMonitorSchema = z
  .object(monitorFields)
  .partial()
  .strict()
  .refine((monitor) => Object.keys(monitor).length > 0, {
    message: "At least one monitor field must be provided.",
  })
  .superRefine((monitor, context) => {
    if (monitor.sslCheck === true && monitor.url !== undefined && !monitor.url.toLowerCase().startsWith("https://")) {
      context.addIssue({
        code: "custom",
        path: ["sslCheck"],
        message: "SSL checking can only be enabled for HTTPS URLs.",
      });
    }
    if (
      monitor.body !== undefined &&
      monitor.method !== undefined &&
      !["POST", "PUT", "PATCH"].includes(monitor.method)
    ) {
      context.addIssue({
        code: "custom",
        path: ["body"],
        message: "A request body is only supported for POST, PUT, or PATCH.",
      });
    }
  });

export const listMonitorsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    search: z.string().trim().optional(),
    status: z.enum([
      "pending",
      "up",
      "down",
      "degraded",
      "paused",
      "maintenance",
    ]).optional(),
    tag: z.string().trim().toLowerCase().min(1).optional(),
    sortBy: z.enum(["name", "createdAt", "status"]).default("createdAt"),
    order: z.enum(["asc", "desc"]).default("desc"),
  })
  .strict();

export const monitorIdParamSchema = z
  .object({ id: z.string().regex(/^[\da-f]{24}$/i) })
  .strict();

export type CreateMonitorInput = z.infer<typeof createMonitorSchema>;
export type UpdateMonitorInput = z.infer<typeof updateMonitorSchema>;
export type ListMonitorsQuery = z.infer<typeof listMonitorsQuerySchema>;
