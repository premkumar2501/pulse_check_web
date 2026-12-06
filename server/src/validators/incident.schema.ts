import { z } from "zod";

const objectIdSchema = z.string().regex(/^[\da-f]{24}$/i, "Invalid id.");

export const incidentIdParamSchema = z
  .object({ id: objectIdSchema })
  .strict();

export const monitorIncidentParamSchema = z
  .object({ monitorId: objectIdSchema })
  .strict();

export const listIncidentsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(10),
    status: z.enum(["open", "acknowledged", "resolved"]).optional(),
    monitorId: objectIdSchema.optional(),
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
  })
  .strict()
  .refine(
    ({ from, to }) => from === undefined || to === undefined || from <= to,
    {
      path: ["to"],
      message: "The end date must be on or after the start date.",
    },
  );

export const incidentNoteBodySchema = z
  .object({
    message: z.string().trim().min(1).max(500),
  })
  .strict();

export type ListIncidentsQuery = z.infer<typeof listIncidentsQuerySchema>;
export type IncidentNoteInput = z.infer<typeof incidentNoteBodySchema>;
