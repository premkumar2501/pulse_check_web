import "dotenv/config";
import { readEnv } from "./envSchema.js";

const loaded = readEnv(process.env);
if (!loaded.ok) {
  throw new Error(loaded.message);
}

export const env = loaded.env;
