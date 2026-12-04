import mongoose, { InferSchemaType, Schema } from "mongoose";

const timingsSchema = new Schema(
  {
    dns: Number,
    connect: Number,
    tls: Number,
    ttfb: Number,
    total: { type: Number, required: true },
  },
  { _id: false },
);

export const checkResultSchema = new Schema(
  {
    checkedAt: { type: Date, required: true },
    monitor: {
      type: Schema.Types.ObjectId,
      ref: "Monitor",
      required: true,
    },
    success: { type: Boolean, required: true },
    statusCode: Number,
    responseMs: Number,
    timings: { type: timingsSchema, required: true },
    error: String,
    failedAssertion: String,
    attempt: { type: Number, required: true, min: 1, max: 2 },
  },
  {
    timeseries: {
      timeField: "checkedAt",
      metaField: "monitor",
      granularity: "minutes",
    },
    expireAfterSeconds: 30 * 24 * 60 * 60,
  },
);

export type CheckResultRecord = InferSchemaType<typeof checkResultSchema>;

export const CheckResult =
  (mongoose.models.CheckResult as mongoose.Model<CheckResultRecord> | undefined) ??
  mongoose.model<CheckResultRecord>("CheckResult", checkResultSchema);
