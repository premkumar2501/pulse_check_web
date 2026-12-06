import mongoose from "mongoose";

let percentileSupport: boolean | undefined;
let detectedMongoVersion = "unknown";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function versionParts(buildInfo: unknown): number[] {
  if (!isRecord(buildInfo)) return [];
  const rawVersionArray = buildInfo.versionArray;
  if (Array.isArray(rawVersionArray)) {
    return rawVersionArray
      .filter((part): part is number => typeof part === "number")
      .slice(0, 3);
  }
  if (typeof buildInfo.version === "string") {
    return buildInfo.version
      .split(".")
      .slice(0, 3)
      .map((part) => Number.parseInt(part, 10))
      .filter(Number.isFinite);
  }
  return [];
}

/** Detects `$percentile` support once per process and logs the selected fallback. */
export async function detectMongoPercentileSupport(): Promise<boolean> {
  if (percentileSupport !== undefined) return percentileSupport;
  const database = mongoose.connection.db;
  if (!database) {
    percentileSupport = false;
  } else {
    try {
      const buildInfo: unknown = await database.admin().command({ buildInfo: 1 });
      const parts = versionParts(buildInfo);
      if (parts.length > 0) detectedMongoVersion = parts.join(".");
      percentileSupport = (parts[0] ?? 0) >= 7;
    } catch (error: unknown) {
      percentileSupport = false;
      console.warn(
        JSON.stringify({
          event: "stats_mongo_version_detection_failed",
          errorName: error instanceof Error ? error.name : "UnknownError",
        }),
      );
    }
  }

  console.info(
    JSON.stringify({
      event: "mongo_percentile_strategy_selected",
      mongoVersion: detectedMongoVersion,
      strategy: percentileSupport ? "mongo-percentile" : "quickselect",
    }),
  );
  return percentileSupport;
}
