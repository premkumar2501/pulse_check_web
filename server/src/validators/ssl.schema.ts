import { z } from "zod";

export const sslMonitorIdSchema = z.object({
  id: z.string().regex(/^[\da-f]{24}$/i),
}).strict();

export const expiringSslQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  days: z.coerce.number().int().min(1).max(90).default(30),
}).strict();
