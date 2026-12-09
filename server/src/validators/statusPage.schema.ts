import { z } from "zod";
import { isValidStatusSlug } from "../utils/slug.js";

const objectIdSchema = z
  .string()
  .regex(/^[\da-f]{24}$/i, "Invalid monitor id.");
const slugSchema = z
  .string()
  .refine(
    isValidStatusSlug,
    "Slug must be 3 to 40 lowercase letters, numbers, or hyphens, and cannot be reserved.",
  );
const componentSchema = z
  .object({
    monitor: objectIdSchema,
    displayName: z.string().trim().min(1).max(80),
    order: z.number().default(0),
    group: z.string().trim().max(40).optional(),
  })
  .strict();

export const statusPageIdParamSchema = z
  .object({ id: objectIdSchema })
  .strict();

export const statusPageCreateSchema = z
  .object({
    slug: slugSchema,
    title: z.string().trim().min(1).max(80),
    description: z.string().trim().max(300).optional(),
    brandColor: z
      .string()
      .regex(/^#[\da-fA-F]{6}$/)
      .default("#2563EB"),
    isPublic: z.boolean().default(true),
    showUptimeDays: z
      .union([z.literal(30), z.literal(60), z.literal(90)])
      .default(90),
    components: z.array(componentSchema).max(20).default([]),
  })
  .strict()
  .superRefine((input, context) => {
    const monitorIds = input.components.map((component) => component.monitor);
    if (new Set(monitorIds).size !== monitorIds.length) {
      context.addIssue({
        code: "custom",
        path: ["components"],
        message: "A monitor can appear only once on a status page.",
      });
    }
  });

export const statusPageUpdateSchema = z
  .object({
    slug: slugSchema.optional(),
    title: z.string().trim().min(1).max(80).optional(),
    description: z.string().trim().max(300).optional(),
    brandColor: z
      .string()
      .regex(/^#[\da-fA-F]{6}$/)
      .optional(),
    isPublic: z.boolean().optional(),
    showUptimeDays: z
      .union([z.literal(30), z.literal(60), z.literal(90)])
      .optional(),
    components: z.array(componentSchema).max(20).optional(),
  })
  .strict()
  .superRefine((input, context) => {
    if (Object.keys(input).length === 0) {
      context.addIssue({
        code: "custom",
        path: [],
        message: "At least one field must be provided.",
      });
    }
    if (input.components) {
      const monitorIds = input.components.map((component) => component.monitor);
      if (new Set(monitorIds).size !== monitorIds.length) {
        context.addIssue({
          code: "custom",
          path: ["components"],
          message: "A monitor can appear only once on a status page.",
        });
      }
    }
  });

export const statusPageSlugAvailableQuerySchema = z
  .object({ slug: slugSchema })
  .strict();

export const statusPageEmptyQuerySchema = z.object({}).strict();

export const publicStatusSlugParamSchema = z
  .object({ slug: slugSchema })
  .strict();

export type StatusPageCreateInput = z.infer<typeof statusPageCreateSchema>;
export type StatusPageUpdateInput = z.infer<typeof statusPageUpdateSchema>;
export type StatusPageComponentInput = z.infer<typeof componentSchema>;
