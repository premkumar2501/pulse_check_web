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

const secretValue = (name: string) =>
  z
    .string({ error: `${name} is required.` })
    .min(16, `${name} must be at least 16 characters.`);

const positiveInt = (name: string, fallback: number) =>
  z.coerce
    .number({ error: `${name} must be a whole number.` })
    .int(`${name} must be a whole number.`)
    .min(1, `${name} must be at least 1.`)
    .default(fallback);

const trustProxyValues = new Set([
  "true",
  "false",
  "loopback",
  "linklocal",
  "uniquelocal",
]);

/**
 * Parses Express `trust proxy` values from a string.
 * Returns undefined when the value is not a supported setting.
 */
export function parseTrustProxy(
  value: string,
): boolean | number | string | undefined {
  if (value === "true") return true;
  if (value === "false") return false;
  if (/^\d+$/.test(value)) return Number(value);
  if (trustProxyValues.has(value)) return value;
  return undefined;
}

function splitList(value: string): string[] {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function isOrigin(value: string): boolean {
  try {
    return new URL(value).origin === value;
  } catch {
    return false;
  }
}

export const envSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    DATABASE_URL: z.string().min(1, "DATABASE_URL is required."),
    REDIS_URL: z
      .string()
      .url("REDIS_URL must be a valid Redis URL.")
      .refine(
        (value) => ["redis:", "rediss:"].includes(new URL(value).protocol),
        "REDIS_URL must use redis:// or rediss://.",
      ),
    TRUST_PROXY: z.string().default("false"),
    CORS_ORIGINS: z.string().optional(),
    JSON_BODY_LIMIT: z
      .string()
      .regex(/^\d+(b|kb|mb)$/i, "JSON_BODY_LIMIT must look like 100kb.")
      .default("100kb"),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),
    JWT_SECRET: secretValue("JWT_SECRET"),
    JWT_EXPIRES_IN: z.string().min(1).default("15m"),
    JWT_REFRESH_EXPIRES_IN: z.string().min(1).default("7d"),
    OTP_SECRET: secretValue("OTP_SECRET"),
    ENCRYPTION_KEY: base64EncryptionKey,
    WORKER_CONCURRENCY: positiveInt("WORKER_CONCURRENCY", 10),
    SSL_WORKER_CONCURRENCY: positiveInt("SSL_WORKER_CONCURRENCY", 5),
    NOTIFY_CONCURRENCY: positiveInt("NOTIFY_CONCURRENCY", 5),
    APP_URL: z.string().url().default("http://localhost:5173"),
    SMTP_HOST: z.string().min(1).optional(),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
    SMTP_USER: z.string().min(1).optional(),
    SMTP_PASS: z.string().min(1).optional(),
    SMTP_FROM: z.string().min(1).optional(),
    RATE_LIMIT_GLOBAL_MAX: positiveInt("RATE_LIMIT_GLOBAL_MAX", 300),
    RATE_LIMIT_GLOBAL_WINDOW_SEC: positiveInt(
      "RATE_LIMIT_GLOBAL_WINDOW_SEC",
      60,
    ),
    RATE_LIMIT_AUTH_MAX: positiveInt("RATE_LIMIT_AUTH_MAX", 10),
    RATE_LIMIT_AUTH_WINDOW_SEC: positiveInt(
      "RATE_LIMIT_AUTH_WINDOW_SEC",
      900,
    ),
    CHECK_NOW_LIMIT: positiveInt("CHECK_NOW_LIMIT", 1),
    CHECK_NOW_WINDOW_SEC: positiveInt("CHECK_NOW_WINDOW_SEC", 10),
    ALERT_TEST_LIMIT: positiveInt("ALERT_TEST_LIMIT", 5),
    ALERT_TEST_WINDOW_SEC: positiveInt("ALERT_TEST_WINDOW_SEC", 60),
    PUBLIC_STATUS_LIMIT: positiveInt("PUBLIC_STATUS_LIMIT", 60),
    PUBLIC_STATUS_WINDOW_SEC: positiveInt("PUBLIC_STATUS_WINDOW_SEC", 60),
  })
  .superRefine((config, context) => {
    if (parseTrustProxy(config.TRUST_PROXY) === undefined) {
      context.addIssue({
        code: "custom",
        path: ["TRUST_PROXY"],
        message:
          "TRUST_PROXY must be true, false, a hop count, loopback, linklocal, or uniquelocal.",
      });
    }

    if (config.CORS_ORIGINS !== undefined) {
      const origins = splitList(config.CORS_ORIGINS);
      if (origins.length === 0) {
        context.addIssue({
          code: "custom",
          path: ["CORS_ORIGINS"],
          message: "CORS_ORIGINS must list at least one origin.",
        });
      }
      if (origins.some((origin) => !isOrigin(origin))) {
        context.addIssue({
          code: "custom",
          path: ["CORS_ORIGINS"],
          message:
            "CORS_ORIGINS must be comma-separated origins such as http://localhost:5173, with no paths.",
        });
      }
    }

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

type ParsedEnv = z.infer<typeof envSchema>;

export type AppEnv = ParsedEnv & {
  trustProxy: boolean | number | string;
  corsOrigins: readonly string[];
};

/**
 * Formats a Zod environment failure as one readable startup message.
 */
export function formatEnvError(error: z.ZodError): string {
  const lines = error.issues.map((issue) => {
    const path = issue.path.length > 0 ? issue.path.join(".") : "env";
    return `${path}: ${issue.message}`;
  });
  return `Invalid environment configuration:\n${lines.join("\n")}`;
}

function corsOriginsFrom(config: ParsedEnv): string[] {
  if (config.CORS_ORIGINS === undefined) {
    return [new URL(config.APP_URL).origin];
  }
  return splitList(config.CORS_ORIGINS).map((origin) => new URL(origin).origin);
}

/**
 * Validates a process environment without exiting.
 * Unknown operating-system variables are ignored.
 */
export function readEnv(
  source: NodeJS.ProcessEnv,
): { ok: true; env: AppEnv } | { ok: false; message: string } {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    return { ok: false, message: formatEnvError(parsed.error) };
  }

  const trustProxy = parseTrustProxy(parsed.data.TRUST_PROXY);
  if (trustProxy === undefined) {
    return {
      ok: false,
      message:
        "Invalid environment configuration:\nTRUST_PROXY: TRUST_PROXY must be true, false, a hop count, loopback, linklocal, or uniquelocal.",
    };
  }

  return {
    ok: true,
    env: {
      ...parsed.data,
      trustProxy,
      corsOrigins: corsOriginsFrom(parsed.data),
    },
  };
}
