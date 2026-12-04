import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required."),
  REDIS_URL: z
    .string()
    .url("REDIS_URL must be a valid Redis URL.")
    .refine(
      (value) => ["redis:", "rediss:"].includes(new URL(value).protocol),
      "REDIS_URL must use redis:// or rediss://.",
    ),
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).default(10),
});

export const env = envSchema.parse(process.env);
