import { User } from "../models/user.modal";
import { sendError, sendSuccess } from "../utils/apiResponse";
import { catchAsync } from "../utils/catchAsync";
import { comparePassword, hashPassword } from "../utils/hashPassword";
import { generateOtp, hashOtp, verifyOtp } from "../utils/otp";
import {
  createAccessToken,
  createRefreshToken,
  hashToken,
  verifyToken,
} from "../utils/tokens";
import { randomBytes } from "node:crypto";
import { HttpStatus } from "../utils/httpStatus";

function publicUser(user: {
  _id: unknown;
  name: string;
  email: string;
  isEmailVerified?: boolean | null;
  lastLoginAt?: Date | null;
}) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    isEmailVerified: user.isEmailVerified,
    lastLoginAt: user.lastLoginAt,
  };
}

const register = catchAsync(async (req, res) => {
  const { email, name, password } = req.body;
  const user = await User.findOne({ email });
  if (user) {
    sendError(res, "User already exists", HttpStatus.CONFLICT);
    return;
  }

  const passwordHash = await hashPassword(password);
  const otp = generateOtp();
  const created = await User.create({
    name,
    email,
    passwordHash,
    otpExpiredAt: new Date(Date.now() + 5 * 60 * 1000),
    hashOtp: hashOtp(otp),
  });

  sendSuccess(
    res,
    { user: publicUser(created), otp },
    "Registration successful. Verify the email with the OTP.",
    HttpStatus.CREATED,
  );
});

const login = catchAsync(async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email }).select("+passwordHash");

  if (!user || !(await comparePassword(password, user.passwordHash))) {
    sendError(res, "Invalid email or password", HttpStatus.UNAUTHORIZED);
    return;
  }

  const accessToken = createAccessToken(String(user._id));
  const refreshToken = createRefreshToken(String(user._id));
  const refreshExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  user.lastLoginAt = new Date();
  await user.set("refreshTokens", [
    ...(user.refreshTokens ?? []).filter(
      (token) => token.expiresAt > new Date(),
    ),
    {
      tokenHash: hashToken(refreshToken),
      userAgent: req.get("user-agent"),
      ip: req.ip,
      expiresAt: refreshExpiresAt,
    },
  ]);
  await user.save();

  sendSuccess(
    res,
    { user: publicUser(user), accessToken, refreshToken },
    "Login successful",
  );
});

const verifyEmail = catchAsync(async (req, res) => {
  const { email, otp } = req.body;
  const user = await User.findOne({ email }).select("+hashOtp +otpExpiredAt");

  if (!user) {
    sendError(res, "Invalid or expired OTP", HttpStatus.BAD_REQUEST);
    return;
  }
  if (
    user.isEmailVerified ||
    !user.hashOtp ||
    !user.otpExpiredAt ||
    user.otpExpiredAt < new Date() ||
    !verifyOtp(otp, user.hashOtp)
  ) {
    sendError(res, "Invalid or expired OTP", HttpStatus.BAD_REQUEST);
    return;
  }

  user.isEmailVerified = true;
  user.hashOtp = null;
  user.otpExpiredAt = null;
  await user.save();

  sendSuccess(res, { user: publicUser(user) }, "Email verified successfully");
});

const resendOtp = catchAsync(async (req, res) => {
  const user = await User.findOne({ email: req.body.email });
  if (!user) {
    sendError(res, "User not found", HttpStatus.NOT_FOUND);
    return;
  }
  if (user.isEmailVerified) {
    sendError(res, "Email is already verified", HttpStatus.BAD_REQUEST);
    return;
  }

  const otp = generateOtp();
  user.hashOtp = hashOtp(otp);
  user.otpExpiredAt = new Date(Date.now() + 5 * 60 * 1000);
  await user.save();

  sendSuccess(res, { otp }, "A new OTP has been generated");
});

const forgotPassword = catchAsync(async (req, res) => {
  const user = await User.findOne({ email: req.body.email });
  if (!user) {
    sendSuccess(
      res,
      null,
      "If the email exists, a password reset link will be sent",
    );
    return;
  }

  const token = randomBytes(32).toString("hex");
  user.passwordResetToken = hashToken(token);
  user.passwordResetExpires = new Date(Date.now() + 15 * 60 * 1000);
  await user.save();

  sendSuccess(
    res,
    { resetToken: token },
    "If the email exists, a password reset link will be sent",
  );
});

const resetPassword = catchAsync(async (req, res) => {
  const { token, password } = req.body;
  const tokenHash = hashToken(token);
  const user = await User.findOne({
    passwordResetToken: tokenHash,
    passwordResetExpires: { $gt: new Date() },
  }).select("+passwordHash +passwordResetToken +passwordResetExpires");

  if (!user) {
    sendError(res, "Invalid or expired reset token", HttpStatus.BAD_REQUEST);
    return;
  }

  user.passwordHash = await hashPassword(password);
  user.passwordResetToken = null;
  user.passwordResetExpires = null;
  user.set("refreshTokens", []);
  await user.save();

  sendSuccess(res, null, "Password reset successful");
});

const refresh = catchAsync(async (req, res) => {
  let payload;
  try {
    payload = verifyToken(req.body.refreshToken, "refresh");
  } catch {
    sendError(res, "Invalid or expired refresh token", HttpStatus.UNAUTHORIZED);
    return;
  }

  const tokenHash = hashToken(req.body.refreshToken);
  const user = await User.findOne({ _id: payload.sub }).select("+refreshTokens");
  const storedToken = user?.refreshTokens?.find(
    (token) => token.tokenHash === tokenHash && token.expiresAt > new Date(),
  );

  if (!user || !storedToken) {
    sendError(res, "Invalid or expired refresh token", HttpStatus.UNAUTHORIZED);
    return;
  }

  user.set(
    "refreshTokens",
    (user.refreshTokens ?? []).filter(
      (token) => token.tokenHash !== tokenHash,
    ),
  );
  const accessToken = createAccessToken(String(user._id));
  const refreshToken = createRefreshToken(String(user._id));
  user.refreshTokens.push({
    tokenHash: hashToken(refreshToken),
    userAgent: req.get("user-agent"),
    ip: req.ip,
    expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
  });
  await user.save();

  sendSuccess(res, { accessToken, refreshToken }, "Token refreshed");
});

const logout = catchAsync(async (req, res) => {
  const bodyToken = req.body?.refreshToken as string | undefined;
  const bearer = req.get("authorization")?.startsWith("Bearer ")
    ? req.get("authorization")?.slice(7)
    : undefined;
  const refreshToken = bodyToken ?? bearer;

  if (!refreshToken) {
    sendSuccess(res, null, "Logout successful");
    return;
  }

  const tokenHash = hashToken(refreshToken);
  await User.updateOne(
    { "refreshTokens.tokenHash": tokenHash },
    { $pull: { refreshTokens: { tokenHash } } },
  );
  sendSuccess(res, null, "Logout successful");
});

const me = catchAsync(async (req, res) => {
  const authorization = req.get("authorization");
  if (!authorization?.startsWith("Bearer ")) {
    sendError(res, "Authentication required", HttpStatus.UNAUTHORIZED);
    return;
  }

  let payload;
  try {
    payload = verifyToken(authorization.slice(7), "access");
  } catch {
    sendError(res, "Invalid or expired access token", HttpStatus.UNAUTHORIZED);
    return;
  }

  const user = await User.findById(payload.sub);
  if (!user) {
    sendError(res, "User not found", HttpStatus.UNAUTHORIZED);
    return;
  }
  sendSuccess(res, { user: publicUser(user) });
});

export default {
  register,
  login,
  verifyEmail,
  resendOtp,
  forgotPassword,
  resetPassword,
  refresh,
  logout,
  me,
};
