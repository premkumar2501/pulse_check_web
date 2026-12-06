import mongoose, {
  InferSchemaType,
  Schema,
  type HydratedDocument,
} from "mongoose";

const incidentTimelineSchema = new Schema(
  {
    at: { type: Date, default: Date.now, required: true },
    type: {
      type: String,
      enum: ["opened", "acknowledged", "note", "resolved"],
      required: true,
    },
    message: { type: String, required: true, maxlength: 500 },
    by: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { _id: false },
);

export const incidentSchema = new Schema(
  {
    monitor: {
      type: Schema.Types.ObjectId,
      ref: "Monitor",
      required: true,
      index: true,
    },
    owner: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    status: {
      type: String,
      enum: ["open", "acknowledged", "resolved"],
      default: "open",
      required: true,
    },
    cause: { type: String, required: true },
    startedAt: { type: Date, required: true },
    acknowledgedAt: Date,
    acknowledgedBy: { type: Schema.Types.ObjectId, ref: "User" },
    resolvedAt: Date,
    durationSec: { type: Number, min: 0 },
    failedChecks: { type: Number, min: 0, default: 0, required: true },
    timeline: { type: [incidentTimelineSchema], default: () => [] },
  },
  { timestamps: true },
);

incidentSchema.index({ monitor: 1, startedAt: -1 });
incidentSchema.index({ owner: 1, status: 1, startedAt: -1 });
incidentSchema.index(
  { monitor: 1 },
  {
    unique: true,
    partialFilterExpression: {
      status: { $in: ["open", "acknowledged"] },
    },
  },
);

export type IncidentRecord = InferSchemaType<typeof incidentSchema>;
export type IncidentDocument = HydratedDocument<IncidentRecord>;

export const Incident =
  (mongoose.models.Incident as mongoose.Model<IncidentRecord> | undefined) ??
  mongoose.model<IncidentRecord>("Incident", incidentSchema);
