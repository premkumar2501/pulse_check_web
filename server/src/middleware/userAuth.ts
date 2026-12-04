import type { RequestHandler } from "express";
import { HttpError } from "../utils/httpError.js";
import { verifyToken } from "../utils/tokens.js";

declare global {
  namespace Express {
    interface Request {
      user?: { id: string };
    }
  }
}

export const userAuth: RequestHandler = (req, _res, next) => {
  const authorization = req.get("authorization");
  if (!authorization?.startsWith("Bearer ")) {
    next(new HttpError(401, "Authentication required."));
    return;
  }

  try {
    const payload = verifyToken(authorization.slice(7), "access");
    if (!payload.sub) {
      next(new HttpError(401, "Invalid or expired access token."));
      return;
    }
    req.user = { id: payload.sub };
    next();
  } catch {
    next(new HttpError(401, "Invalid or expired access token."));
  }
};