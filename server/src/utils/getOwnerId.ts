import { Request } from "express";
import { HttpError } from "./httpError";

export function getOwnerId(req: Request): string {
  const ownerId = req.user?.id;
  if (!ownerId) throw new HttpError(401, "Authentication required.");
  return ownerId;
}
