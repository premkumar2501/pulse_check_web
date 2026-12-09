import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isEventSubscribed,
  isWithinCooldown,
  wasResolvedAnnounced,
} from "./notification-policy.js";
import { createWebhookSignature } from "../utils/signature.js";
import { maskSecret, maskWebhookUrl } from "../utils/secretMasking.js";

if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = "mongodb://127.0.0.1:27017/pulsecheck_test";
}
if (!process.env.REDIS_URL) process.env.REDIS_URL = "redis://127.0.0.1:6379";
process.env.ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");

test("cooldown blocks only alerts sent within the configured window", () => {
  const now = new Date("2025-01-01T00:10:00.000Z");
  assert.equal(
    isWithinCooldown(new Date("2025-01-01T00:01:00.000Z"), 10, now),
    true,
  );
  assert.equal(
    isWithinCooldown(new Date("2025-01-01T00:00:00.000Z"), 10, now),
    false,
  );
  assert.equal(isWithinCooldown(null, 10, now), false);
});

test("resolved alerts require an opening alert to have been sent", () => {
  assert.equal(wasResolvedAnnounced(true), true);
  assert.equal(wasResolvedAnnounced(false), false);
});

test("event subscription filters only subscribed events", () => {
  assert.equal(isEventSubscribed(["incident_opened"], "incident_opened"), true);
  assert.equal(
    isEventSubscribed(["incident_opened"], "incident_resolved"),
    false,
  );
});

test("webhook signatures use HMAC-SHA256 with the required prefix", () => {
  assert.equal(
    createWebhookSignature(
      "The quick brown fox jumps over the lazy dog",
      "key",
    ),
    "sha256=f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8",
  );
});

test("secret masks reveal only the final four characters", () => {
  assert.equal(maskSecret("token-1234"), "****1234");
  assert.equal(
    maskWebhookUrl(
      "https://hooks.slack.com/services/T000/B000/SECRET1234?token=private",
    ),
    "https://hooks.slack.com/.../****1234",
  );
});

test("AES-256-GCM encrypt/decrypt round trip preserves the original value", async () => {
  const { decrypt, encrypt } = await import("../utils/crypto.js");
  const secret = "sensitive-webhook-token";
  const encrypted = encrypt(secret);
  assert.notEqual(encrypted, secret);
  assert.equal(decrypt(encrypted), secret);
});
