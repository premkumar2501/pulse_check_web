import { createHmac } from "node:crypto";

export function createWebhookSignature(
  rawBody: string,
  secret: string,
): string {
  const digest = createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  return `sha256=${digest}`;
}
