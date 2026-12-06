import { HttpError } from "./httpError.js";

export const RESERVED_STATUS_SLUGS = [
  "admin",
  "api",
  "app",
  "login",
  "register",
  "status",
  "www",
  "public",
  "static",
  "assets",
  "support",
  "docs",
  "help",
  "blog",
] as const;

const reservedSlugs = new Set<string>(RESERVED_STATUS_SLUGS);

/** Returns whether a status-page slug meets the public route rules. */
export function isValidStatusSlug(slug: string): boolean {
  return (
    /^[a-z0-9-]{3,40}$/.test(slug) &&
    !slug.startsWith("-") &&
    !slug.endsWith("-") &&
    !reservedSlugs.has(slug)
  );
}

/** Throws a request error when a slug is malformed or reserved. */
export function assertValidStatusSlug(slug: string): void {
  if (!isValidStatusSlug(slug)) {
    throw new HttpError(400, "Invalid status page slug.");
  }
}
