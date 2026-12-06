import mongoose, { InferSchemaType, Schema } from "mongoose";

const rollupSchema = new Schema(
  {
    monitor: {
      type: Schema.Types.ObjectId,
      ref: "Monitor",
      required: true,
    },
    owner: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    granularity: {
      type: String,
      enum: ["hour", "day"],
      required: true,
    },
    bucketStart: { type: Date, required: true },
    totalChecks: { type: Number, required: true },
    successChecks: { type: Number, required: true },
    uptimePct: { type: Number, default: null },
    avgMs: { type: Number, default: null },
    minMs: { type: Number, default: null },
    maxMs: { type: Number, default: null },
    p95Ms: { type: Number, default: null },
    downtimeSec: { type: Number, required: true },
    computedAt: { type: Date, required: true },
  },
  { timestamps: false },
);

rollupSchema.index(
  { monitor: 1, granularity: 1, bucketStart: -1 },
  { unique: true },
);
rollupSchema.index({ owner: 1, granularity: 1, bucketStart: -1 });
rollupSchema.index({
  owner: 1,
  monitor: 1,
  granularity: 1,
  bucketStart: -1,
});
rollupSchema.index({ granularity: 1, bucketStart: 1 });
rollupSchema.index(
  { bucketStart: 1 },
  {
    name: "rollup_hour_bucket_ttl",
    expireAfterSeconds: 400 * 24 * 60 * 60,
    partialFilterExpression: { granularity: "hour" },
  },
);
rollupSchema.index(
  { bucketStart: 1 },
  {
    name: "rollup_day_bucket_ttl",
    expireAfterSeconds: 800 * 24 * 60 * 60,
    partialFilterExpression: { granularity: "day" },
  },
);

export type RollupRecord = InferSchemaType<typeof rollupSchema>;

export const Rollup =
  (mongoose.models.Rollup as mongoose.Model<RollupRecord> | undefined) ??
  mongoose.model<RollupRecord>("Rollup", rollupSchema);
