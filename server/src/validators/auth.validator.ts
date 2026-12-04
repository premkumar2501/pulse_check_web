import { z } from "zod";

const createUser = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Name is required")
    .max(100, "Name must be at most 100 Charactors"),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("A valid email is required"),
  password: z.string().min(8, "Password must be 8 charactors"),
});

const loginUser = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("A valid email is required"),
  password: z.string().min(8, "Password must be 8 charactors"),
});

const emailOnly = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("A valid email is required"),
});

const verifyEmail = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("A valid email is required"),
  otp: z.string().trim().regex(/^\d{6}$/, "OTP must be 6 digits"),
});

const forgotPassword = emailOnly;

const resetPassword = z.object({
  token: z.string().trim().min(1, "Reset token is required"),
  password: z.string().min(8, "Password must be 8 charactors"),
});

const refreshToken = z.object({
  refreshToken: z.string().trim().min(1, "Refresh token is required"),
});

export default {
  createUser,
  loginUser,
  emailOnly,
  verifyEmail,
  forgotPassword,
  resetPassword,
  refreshToken,
};
