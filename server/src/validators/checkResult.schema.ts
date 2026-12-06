import { z } from "zod";

const objectIdSchema = z.string().regex(/^[\da-f]{24}$/i);
const isoDateSchema = z
  .string()
  .datetime({ offset: true })
  .transform((value) => new Date(value));

export const monitorStatsIdParamSchema = z
  .object({ id: objectIdSchema })
  .strict();

export const monitorStatsQuerySchema = z
  .object({
    range: z.enum(["24h", "7d", "30d", "90d"]).default("24h"),
  })
  .strict();

export const checkHistoryQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(10),
    success: z
      .enum(["true", "false"])
      .transform((value) => value === "true")
      .optional(),
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
  })
  .strict()
  .superRefine((query, context) => {
    const effectiveTo = query.to ?? new Date();
    if (query.from && query.from > effectiveTo) {
      context.addIssue({
        code: "custom",
        path: ["from"],
        message: "`from` must be earlier than or equal to `to`.",
      });
      return;
    }
    if (
      query.from &&
      effectiveTo.getTime() - query.from.getTime() > 90 * 24 * 60 * 60 * 1000
    ) {
      context.addIssue({
        code: "custom",
        path: ["from"],
        message: "Check history ranges cannot exceed 90 days.",
      });
    }
  });

export const checkNowIdParamSchema = z
  .object({ id: objectIdSchema })
  .strict();

export const monitorSummaryQuerySchema = z.object({}).strict();

export const sparklinesQuerySchema = z
  .object({
    ids: z
      .string()
      .min(1)
      .transform((value) => value.split(","))
      .pipe(z.array(objectIdSchema).min(1).max(50)),
  })
  .strict();

export type CheckHistoryQuery = z.infer<typeof checkHistoryQuerySchema>;
export type MonitorStatsQuery = z.infer<typeof monitorStatsQuerySchema>;
export type SparklineQuery = z.infer<typeof sparklinesQuerySchema>;
