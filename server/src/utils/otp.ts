import { randomInt, createHmac, timingSafeEqual } from "node:crypto";

export function generateOtp(length = 6): string {
  const max = 10 ** length;
  return randomInt(0, max).toString().padStart(length, "0");
}

export function hashOtp(otp: string): string {
  return createHmac("sha256", process.env.OTP_SECRET!)
    .update(otp)
    .digest("hex");
}

export function verifyOtp(otp: string, storedHash: string): boolean {
  const a = Buffer.from(hashOtp(otp), "hex");
  const b = Buffer.from(storedHash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}
