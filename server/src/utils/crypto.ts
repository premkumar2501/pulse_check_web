import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { env } from "../config/env.js";

const algorithm = "aes-256-gcm";
const ivLength = 12;

function getEncryptionKey(): Buffer {
  const key = Buffer.from(env.ENCRYPTION_KEY, "base64");
  if (key.length !== 32) {
    throw new Error("ENCRYPTION_KEY must decode to exactly 32 bytes.");
  }
  return key;
}

/**
 * Encrypts text using AES-256-GCM and returns a versioned-safe encoded payload.
 */
export function encrypt(text: string): string {
  const iv = randomBytes(ivLength);
  const cipher = createCipheriv(algorithm, getEncryptionKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(text, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return [
    iv.toString("base64"),
    authTag.toString("base64"),
    ciphertext.toString("base64"),
  ].join(".");
}

/**
 * Authenticates and decrypts an AES-256-GCM payload produced by encrypt().
 */
export function decrypt(payload: string): string {
  const [encodedIv, encodedTag, encodedCiphertext, extra] = payload.split(".");
  if (!encodedIv || !encodedTag || encodedCiphertext === undefined || extra) {
    throw new Error("Encrypted value has an invalid format.");
  }

  const iv = Buffer.from(encodedIv, "base64");
  const authTag = Buffer.from(encodedTag, "base64");
  if (iv.length !== ivLength || authTag.length !== 16) {
    throw new Error("Encrypted value has an invalid format.");
  }

  const decipher = createDecipheriv(algorithm, getEncryptionKey(), iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([
    decipher.update(Buffer.from(encodedCiphertext, "base64")),
    decipher.final(),
  ]).toString("utf8");
}
