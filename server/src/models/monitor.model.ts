import mongoose, {
  InferSchemaType,
  Schema,
  type HydratedDocument,
} from "mongoose";

const sslSchema = new Schema(
  {
    enabled: { type: Boolean, default: false, required: true },
    status: {
      type: String,
      enum: ["unknown", "valid", "expiring", "expired", "invalid", "error"],
      default: "unknown",
      required: true,
    },
    validFrom: Date,
    validTo: Date,
    issuer: { type: String, maxlength: 200 },
    subject: { type: String, maxlength: 200 },
    fingerprint256: { type: String, maxlength: 128 },
    authorized: Boolean,
    authorizationError: { type: String, maxlength: 80 },
    lastCheckedAt: Date,
    lastError: {
      type: String,
      enum: ["TIMEOUT", "DNS_FAILED", "CONNECTION_REFUSED", "TLS_ERROR", "UNSAFE_URL", "NOT_HTTPS"],
      maxlength: 40,
    },
    lastAlertThreshold: { type: Number, default: null },
  },
  { _id: false },
);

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
    ssl: { type: sslSchema, default: () => ({}) },
    sslWarnDays: {
      type: [{ type: Number, enum: [30, 14, 7, 3, 1] }],
      default: () => [30, 14, 7, 3, 1],
      validate: {
        validator: (days: number[]) =>
          new Set(days).size === days.length &&
          days.every((day, index) => index === 0 || day < (days[index - 1] ?? Infinity)),
        message: "SSL warning days must be unique and sorted descending.",
      },
    },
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
