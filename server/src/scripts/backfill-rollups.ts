import "dotenv/config";
import mongoose from "mongoose";
import { env } from "../config/env.js";
import { backfillRollupsRange } from "../services/rollup.service.js";
import { dayBucketStart } from "../utils/buckets.js";

function parseDateFlag(flag: string): Date {
  const index = process.argv.indexOf(flag);
  const raw = index >= 0 ? process.argv[index + 1] : undefined;
  if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    throw new Error(`Expected ${flag} YYYY-MM-DD.`);
  }
  const parsed = new Date(`${raw}T00:00:00.000Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== raw) {
    throw new Error(`Invalid date for ${flag}.`);
  }
  return parsed;
}

async function main(): Promise<void> {
  const allowedArgs = new Set(["--from", "--to"]);
  for (const arg of process.argv.slice(2)) {
    if (arg.startsWith("--") && !allowedArgs.has(arg)) {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  const from = dayBucketStart(parseDateFlag("--from"));
  const to = dayBucketStart(parseDateFlag("--to"));
  if (from.getTime() > to.getTime()) {
    throw new Error("--from must be earlier than or equal to --to.");
  }

  await mongoose.connect(env.DATABASE_URL);
  const startedAt = Date.now();
  const result = await backfillRollupsRange(from, to);
  console.info(
    JSON.stringify({
      event: "manual_rollup_backfill_completed",
      bucketsProcessed: result.bucketsProcessed,
      monitorsProcessed: result.monitorsProcessed,
      durationMs: Date.now() - startedAt,
    }),
  );
}

void main()
  .catch((error: unknown) => {
    console.error(
      JSON.stringify({
        event: "manual_rollup_backfill_failed",
        errorName: error instanceof Error ? error.name : "UnknownError",
        message: error instanceof Error ? error.message : "Unknown error",
      }),
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
