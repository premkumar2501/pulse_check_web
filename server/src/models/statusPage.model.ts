import mongoose, { InferSchemaType, Schema } from "mongoose";

const statusPageComponentSchema = new Schema(
  {
    monitor: {
      type: Schema.Types.ObjectId,
      ref: "Monitor",
      required: true,
    },
    displayName: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 80,
    },
    order: { type: Number, required: true, default: 0 },
    group: { type: String, trim: true, maxlength: 40 },
  },
  { _id: true },
);

export const statusPageSchema = new Schema(
  {
    owner: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      minlength: 3,
      maxlength: 40,
      match: /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])$/,
    },
    title: { type: String, required: true, trim: true, minlength: 1, maxlength: 80 },
    description: { type: String, trim: true, maxlength: 300 },
    brandColor: {
      type: String,
      default: "#2563EB",
      match: /^#[\da-fA-F]{6}$/,
      required: true,
    },
    isPublic: { type: Boolean, default: true, required: true },
    showUptimeDays: {
      type: Number,
      enum: [30, 60, 90],
      default: 90,
      required: true,
    },
    components: {
      type: [statusPageComponentSchema],
      default: () => [],
      validate: {
        validator: (components: unknown[]) => components.length <= 20,
        message: "A status page can have at most 20 components.",
      },
    },
  },
  { timestamps: true },
);

statusPageSchema.index({ owner: 1, createdAt: -1 });

export type StatusPageRecord = InferSchemaType<typeof statusPageSchema>;

export const StatusPage =
  (mongoose.models.StatusPage as mongoose.Model<StatusPageRecord> | undefined) ??
  mongoose.model<StatusPageRecord>("StatusPage", statusPageSchema);
