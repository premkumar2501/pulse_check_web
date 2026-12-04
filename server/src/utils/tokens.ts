import { createHmac, randomBytes } from "node:crypto";
import * as jwt from "jsonwebtoken";
import type { JwtPayload, SignOptions } from "jsonwebtoken";

const accessExpiresIn = (process.env.JWT_EXPIRES_IN ?? "15m") as SignOptions["expiresIn"];
const refreshExpiresIn = (process.env.JWT_REFRESH_EXPIRES_IN ?? "7d") as SignOptions["expiresIn"];

function secret(): string {
  const value = process.env.JWT_SECRET;
  if (!value) throw new Error("JWT_SECRET is not configured");
  return value;
}

export function hashToken(token: string): string {
  return createHmac("sha256", secret()).update(token).digest("hex");
}

export function createAccessToken(userId: string): string {
  return jwt.sign({ sub: userId, type: "access" }, secret(), {
    expiresIn: accessExpiresIn,
  } as SignOptions);
}

export function createRefreshToken(userId: string): string {
  return jwt.sign(
    { sub: userId, type: "refresh", nonce: randomBytes(16).toString("hex") },
    secret(),
    { expiresIn: refreshExpiresIn } as SignOptions,
  );
}

export function verifyToken(token: string, type: "access" | "refresh"): JwtPayload {
  const payload = jwt.verify(token, secret());
  if (typeof payload === "string" || payload.type !== type || !payload.sub) {
    throw new Error("Invalid token");
  }
  return payload;
}
