import mongoose, {
  InferSchemaType,
  Schema,
  type HydratedDocument,
} from "mongoose";

export const alertEventValues = [
  "incident_opened",
  "incident_resolved",
] as const;

export type AlertChannelType = "email" | "slack" | "discord" | "webhook";
export type AlertEvent = (typeof alertEventValues)[number];
export type AlertLastStatus = "sent" | "failed";

export interface StoredAlertChannelConfig {
  to?: string;
  webhookUrl?: string;
  url?: string;
  secret?: string;
}

const alertChannelConfigSchema = new Schema<StoredAlertChannelConfig>(
  {
    to: String,
    webhookUrl: { type: String, select: false },
    url: { type: String, select: false },
    secret: { type: String, select: false },
  },
  { _id: false },
);

export const alertChannelSchema = new Schema(
  {
    owner: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 80 },
    type: {
      type: String,
      enum: ["email", "slack", "discord", "webhook"],
      required: true,
    },
    config: {
      type: alertChannelConfigSchema,
      required: true,
      default: () => ({}),
    },
    events: {
      type: [{ type: String, enum: alertEventValues }],
      default: () => [...alertEventValues],
    },
    cooldownMin: { type: Number, min: 0, max: 1440, default: 10 },
    isActive: { type: Boolean, default: true, required: true },
    lastUsedAt: Date,
    lastStatus: { type: String, enum: ["sent", "failed"] },
    lastError: { type: String, maxlength: 200 },
  },
  { timestamps: true },
);

alertChannelSchema.index({ owner: 1, createdAt: -1 });
alertChannelSchema.index({ owner: 1, name: 1 }, { unique: true });

export type AlertChannelRecord = InferSchemaType<typeof alertChannelSchema>;
export type AlertChannelDocument = HydratedDocument<AlertChannelRecord>;

export const AlertChannel =
  (mongoose.models.AlertChannel as
    | mongoose.Model<AlertChannelRecord>
    | undefined) ??
  mongoose.model<AlertChannelRecord>("AlertChannel", alertChannelSchema);
