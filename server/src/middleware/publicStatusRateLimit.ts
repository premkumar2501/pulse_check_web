import type { RequestHandler } from "express";
import { enforceInMemoryRateLimit } from "../utils/inMemoryRateLimiter.js";

export const publicStatusRateLimit: RequestHandler = (req, res, next) => {
  enforceInMemoryRateLimit(
    `public-status:${req.ip || "unknown"}`,
    60,
    60_000,
    Date.now(),
    "Too many public status requests. Try again in one minute.",
    () => res.setHeader("Retry-After", "60"),
  );
  next();
};
