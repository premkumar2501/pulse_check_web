import "dotenv/config";
import { z } from "zod";

const base64EncryptionKey = z
  .string({
    error:
      "ENCRYPTION_KEY is required. Add the existing base64-encoded 32-byte key to server/.env; do not replace a key used by stored alert secrets.",
  })
  .refine((value) => {
    const decoded = Buffer.from(value, "base64");
    return decoded.length === 32 && decoded.toString("base64") === value;
  }, "ENCRYPTION_KEY must be a base64-encoded 32-byte key.");

const envSchema = z
  .object({
    DATABASE_URL: z.string().min(1, "DATABASE_URL is required."),
    REDIS_URL: z
      .string()
      .url("REDIS_URL must be a valid Redis URL.")
      .refine(
        (value) => ["redis:", "rediss:"].includes(new URL(value).protocol),
        "REDIS_URL must use redis:// or rediss://.",
      ),
    WORKER_CONCURRENCY: z.coerce.number().int().min(1).default(10),
    ENCRYPTION_KEY: base64EncryptionKey,
    SMTP_HOST: z.string().min(1).optional(),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
    SMTP_USER: z.string().min(1).optional(),
    SMTP_PASS: z.string().min(1).optional(),
    SMTP_FROM: z.string().min(1).optional(),
    APP_URL: z.string().url().default("http://localhost:5173"),
    NOTIFY_CONCURRENCY: z.coerce.number().int().min(1).default(5),
  })
  .superRefine((config, context) => {
    const smtpFields = [
      config.SMTP_HOST,
      config.SMTP_USER,
      config.SMTP_PASS,
      config.SMTP_FROM,
    ];
    if (smtpFields.some((value) => value !== undefined)) {
      const requiredKeys = [
        "SMTP_HOST",
        "SMTP_USER",
        "SMTP_PASS",
        "SMTP_FROM",
      ] as const;
      for (const key of requiredKeys) {
        if (!config[key]) {
          context.addIssue({
            code: "custom",
            path: [key],
            message: `${key} is required when SMTP is configured.`,
          });
        }
      }
    }
  });

export const env = envSchema.parse(process.env);
