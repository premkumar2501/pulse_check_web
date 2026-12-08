import pino from "pino";
import { env } from "./env.js";

export const logRedactPaths = [
  "req.headers.authorization",
  "req.headers.cookie",
  "req.headers.set-cookie",
  "headers.authorization",
  "headers.cookie",
  "headers.set-cookie",
  "authorization",
  "cookie",
  "password",
  "passwordHash",
  "token",
  "accessToken",
  "refreshToken",
  "resetToken",
  "otp",
  "hashOtp",
  "secret",
  "webhookUrl",
  "*.authorization",
  "*.cookie",
  "*.password",
  "*.passwordHash",
  "*.token",
  "*.accessToken",
  "*.refreshToken",
  "*.resetToken",
  "*.otp",
  "*.hashOtp",
  "*.secret",
  "*.webhookUrl",
  "*.config.url",
  "*.config.secret",
];

export const logger = pino({
  level: env.LOG_LEVEL,
  redact: {
    paths: logRedactPaths,
    censor: "[Redacted]",
  },
});
