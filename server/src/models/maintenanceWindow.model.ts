import mongoose, {
  InferSchemaType,
  Schema,
  type HydratedDocument,
} from "mongoose";

const maintenanceWindowSchema = new Schema(
  {
    owner: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 100,
    },
    description: { type: String, trim: true, maxlength: 500 },
    monitors: {
      type: [{ type: Schema.Types.ObjectId, ref: "Monitor" }],
      required: true,
      validate: [
        {
          validator: (monitors: Schema.Types.ObjectId[]) =>
            monitors.length >= 1 && monitors.length <= 50,
          message: "A maintenance window must include 1 to 50 monitors.",
        },
        {
          validator: (monitors: Schema.Types.ObjectId[]) =>
            new Set(monitors.map(String)).size === monitors.length,
          message: "A monitor can appear only once in a maintenance window.",
        },
      ],
    },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    suppressAlerts: { type: Boolean, default: true, required: true },
    endedEarlyAt: Date,
  },
  { timestamps: true },
);

maintenanceWindowSchema.index({ owner: 1, startsAt: -1 });
maintenanceWindowSchema.index({ monitors: 1, startsAt: 1, endsAt: 1 });
maintenanceWindowSchema.index(
  { endsAt: 1 },
  { expireAfterSeconds: 180 * 24 * 60 * 60 },
);

export type MaintenanceWindowRecord = InferSchemaType<
  typeof maintenanceWindowSchema
>;
export type MaintenanceWindowDocument =
  HydratedDocument<MaintenanceWindowRecord>;

export const MaintenanceWindow =
  (mongoose.models.MaintenanceWindow as
    | mongoose.Model<MaintenanceWindowRecord>
    | undefined) ??
  mongoose.model<MaintenanceWindowRecord>(
    "MaintenanceWindow",
    maintenanceWindowSchema,
  );
