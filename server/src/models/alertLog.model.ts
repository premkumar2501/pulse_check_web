import mongoose, {
  InferSchemaType,
  Schema,
  type HydratedDocument,
} from "mongoose";

const alertLogSchema = new Schema(
  {
    owner: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    channel: {
      type: Schema.Types.ObjectId,
      ref: "AlertChannel",
      required: true,
    },
    monitor: { type: Schema.Types.ObjectId, ref: "Monitor" },
    incident: { type: Schema.Types.ObjectId, ref: "Incident" },
    dedupeKey: { type: String, maxlength: 300 },
    event: {
      type: String,
      enum: ["incident_opened", "incident_resolved", "ssl_expiring", "ssl_expired", "test"],
      required: true,
    },
    status: {
      type: String,
      enum: ["sent", "failed", "skipped"],
      required: true,
    },
    reason: { type: String, maxlength: 200 },
    attempts: { type: Number, min: 0, default: 0, required: true },
    sentAt: { type: Date, default: Date.now, required: true },
  },
  { timestamps: true },
);

alertLogSchema.index(
  { incident: 1, channel: 1, event: 1 },
  {
    unique: true,
    partialFilterExpression: {
      event: { $in: ["incident_opened", "incident_resolved"] },
    },
  },
);
alertLogSchema.index({ sentAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });
alertLogSchema.index({ owner: 1, channel: 1, sentAt: -1 });
alertLogSchema.index(
  { channel: 1, dedupeKey: 1 },
  { unique: true, partialFilterExpression: { dedupeKey: { $type: "string" } } },
);

export type AlertLogRecord = InferSchemaType<typeof alertLogSchema>;
export type AlertLogDocument = HydratedDocument<AlertLogRecord>;

export const AlertLog =
  (mongoose.models.AlertLog as mongoose.Model<AlertLogRecord> | undefined) ??
  mongoose.model<AlertLogRecord>("AlertLog", alertLogSchema);
