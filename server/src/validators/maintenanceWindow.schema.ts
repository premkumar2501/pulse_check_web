import { z } from "zod";

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DURATION_MS = 7 * DAY_MS;
const objectIdSchema = z.string().regex(/^[\da-f]{24}$/i);
const isoDateSchema = z
  .iso
  .datetime({ offset: true })
  .transform((value) => new Date(value));

function addUtcYear(value: Date): Date {
  const result = new Date(value);
  result.setUTCFullYear(result.getUTCFullYear() + 1);
  return result;
}

function validateWindowDates(
  startsAt: Date,
  endsAt: Date,
  now: Date,
  context: z.RefinementCtx,
): void {
  if (endsAt <= startsAt) {
    context.addIssue({
      code: "custom",
      path: ["endsAt"],
      message: "endsAt must be after startsAt.",
    });
  } else if (endsAt.getTime() - startsAt.getTime() > MAX_DURATION_MS) {
    context.addIssue({
      code: "custom",
      path: ["endsAt"],
      message: "A maintenance window cannot exceed 7 days.",
    });
  }
  if (startsAt > addUtcYear(now)) {
    context.addIssue({
      code: "custom",
      path: ["startsAt"],
      message: "startsAt cannot be more than 1 year ahead.",
    });
  }
  if (endsAt <= now) {
    context.addIssue({
      code: "custom",
      path: ["endsAt"],
      message: "A new maintenance window cannot end in the past.",
    });
  }
}

const monitorIdsSchema = z
  .array(objectIdSchema)
  .min(1)
  .max(50)
  .superRefine((monitorIds, context) => {
    if (
      new Set(monitorIds.map((id) => id.toLowerCase())).size !==
      monitorIds.length
    ) {
      context.addIssue({
        code: "custom",
        message: "A monitor can appear only once in a maintenance window.",
      });
    }
  });

const createFields = {
  title: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).optional(),
  monitors: monitorIdsSchema,
  startsAt: isoDateSchema,
  endsAt: isoDateSchema,
  suppressAlerts: z.boolean().default(true),
};

export const createMaintenanceWindowSchema = z
  .object(createFields)
  .strict()
  .superRefine((input, context) => {
    validateWindowDates(input.startsAt, input.endsAt, new Date(), context);
  });

export const updateMaintenanceWindowSchema = z
  .object({
    ...createFields,
    suppressAlerts: z.boolean(),
  })
  .partial()
  .strict()
  .refine((input) => Object.keys(input).length > 0, {
    message: "At least one maintenance window field must be provided.",
  });

export const maintenanceWindowIdParamSchema = z
  .object({ id: objectIdSchema })
  .strict();

export const listMaintenanceWindowsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    status: z.enum(["upcoming", "active", "completed"]).optional(),
    monitorId: objectIdSchema.optional(),
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
  })
  .strict()
  .superRefine((query, context) => {
    if (query.from && query.to && query.from > query.to) {
      context.addIssue({
        code: "custom",
        path: ["to"],
        message: "to must be on or after from.",
      });
    }
  });

export const emptyMaintenanceWindowQuerySchema = z.object({}).strict();

export const deleteMaintenanceWindowQuerySchema = z
  .object({
    force: z
      .enum(["true", "false"])
      .optional()
      .transform((value) => value === "true"),
  })
  .strict();

export type CreateMaintenanceWindowInput = z.infer<
  typeof createMaintenanceWindowSchema
>;
export type UpdateMaintenanceWindowInput = z.infer<
  typeof updateMaintenanceWindowSchema
>;
export type ListMaintenanceWindowsQuery = z.infer<
  typeof listMaintenanceWindowsQuerySchema
>;
