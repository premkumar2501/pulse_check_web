import mongoose, {
  HydratedDocument,
  InferSchemaType,
  model,
  Schema,
} from "mongoose";

export const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: { type: String, required: true, select: false },
    isEmailVerified: { type: Boolean, default: false },
    passwordResetToken: { type: String, select: false },
    passwordResetExpires: { type: Date, select: false },
    otpExpiredAt: { type: Date, select: false },
    hashOtp: { type: String, select: false },
    lastLoginAt: Date,
    // Refresh tokens (hashed) so they can be revoked per device
    refreshTokens: {
      type: [
        {
          tokenHash: { type: String, required: true },
          userAgent: String,
          ip: String,
          expiresAt: { type: Date, required: true },
        },
      ],
      select: false,
    },
  },
  { timestamps: true },
);

export type IMonitor = InferSchemaType<typeof userSchema>;
export type MonitorDoc = HydratedDocument<IMonitor>;
export const User =
  (mongoose.models.User as mongoose.Model<IMonitor> | undefined) ??
  model<IMonitor>("User", userSchema);
export const Monitor = User;
