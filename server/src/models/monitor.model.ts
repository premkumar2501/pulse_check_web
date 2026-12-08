import mongoose, {
  InferSchemaType,
  Schema,
  type HydratedDocument,
} from "mongoose";

const assertionSchema = new Schema(
  {
    type: {
      type: String,
      enum: ["bodyContains", "jsonPath", "maxResponseMs", "header"],
      required: true,
    },
    target: String,
    operator: {
      type: String,
      enum: ["eq", "neq", "contains", "lt", "gt"],
      required: true,
    },
    value: { type: Schema.Types.Mixed, required: true },
  },
  { _id: false },
);

export const monitorSchema = new Schema(
  {
    owner: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 100 },
    url: { type: String, required: true, trim: true },
    method: {
      type: String,
      enum: ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"],
      default: "GET",
      required: true,
    },
    headers: { type: Map, of: String, default: () => ({}) },
    body: String,
    intervalSec: {
      type: Number,
      enum: [60, 300, 900, 1800],
      default: 300,
      required: true,
    },
    timeoutMs: {
      type: Number,
      default: 10000,
      min: 1000,
      max: 30000,
      required: true,
    },
    expectedStatus: {
      type: [{ type: Number, min: 100, max: 599 }],
      default: () => [200],
    },
    assertions: { type: [assertionSchema], default: () => [] },
    failureThreshold: {
      type: Number,
      default: 3,
      min: 1,
      max: 10,
      required: true,
    },
    recoveryThreshold: {
      type: Number,
      default: 2,
      min: 1,
      max: 10,
      required: true,
    },
    retryBeforeFail: { type: Boolean, default: true, required: true },
    status: {
      type: String,
      enum: ["pending", "up", "down", "degraded", "paused", "maintenance"],
      default: "pending",
      required: true,
    },
    isPaused: { type: Boolean, default: false, required: true },
    consecutiveFailures: { type: Number, default: 0, required: true },
    consecutiveSuccesses: { type: Number, default: 0, required: true },
    lastCheckedAt: Date,
    lastResponseMs: Number,
    nextCheckAt: Date,
    tags: {
      type: [{ type: String, trim: true, lowercase: true }],
      default: () => [],
      validate: {
        validator: (tags: string[]) => tags.length <= 10,
        message: "A monitor can have at most 10 tags.",
      },
    },
    alertChannels: {
      type: [{ type: Schema.Types.ObjectId, ref: "AlertChannel" }],
      default: () => [],
    },
    activeIncident: {
      type: Schema.Types.ObjectId,
      ref: "Incident",
      default: null,
    },
  },
  { timestamps: true },
);

monitorSchema.index({ owner: 1, name: 1 });
monitorSchema.index({ owner: 1, tags: 1 });
monitorSchema.index({ owner: 1, status: 1 });
monitorSchema.index(
  { owner: 1, name: 1, url: 1 },
  { unique: true },
);

export type MonitorRecord = InferSchemaType<typeof monitorSchema>;
export type MonitorDocument = HydratedDocument<MonitorRecord>;

export const Monitor =
  (mongoose.models.Monitor as mongoose.Model<MonitorRecord> | undefined) ??
  mongoose.model<MonitorRecord>("Monitor", monitorSchema);
