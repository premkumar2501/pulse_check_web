import { apiClient } from "./apiClient";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  isEmailVerified: boolean;
  lastLoginAt?: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

interface AuthResult extends AuthTokens {
  user: AuthUser;
}

export const authApi = {
  register: (input: { name: string; email: string; password: string }) =>
    apiClient.post<{ user: AuthUser; otp: string }>(
      "/auth/register",
      input,
      { authenticated: false },
    ),
  login: (input: { email: string; password: string }) =>
    apiClient.post<AuthResult>("/auth/login", input, { authenticated: false }),
  verifyEmail: (input: { email: string; otp: string }) =>
    apiClient.post<{ user: AuthUser }>(
      "/auth/verify-email",
      input,
      { authenticated: false },
    ),
  resendOtp: (email: string) =>
    apiClient.post<{ otp: string }>(
      "/auth/resend-otp",
      { email },
      { authenticated: false },
    ),
  forgotPassword: (email: string) =>
    apiClient.post<{ resetToken?: string }>(
      "/auth/forgot-password",
      { email },
      { authenticated: false },
    ),
  resetPassword: (input: { token: string; password: string }) =>
    apiClient.post<null>("/auth/reset-password", input, {
      authenticated: false,
    }),
  logout: (refreshToken: string | undefined) =>
    apiClient.post<null>(
      "/auth/logout",
      refreshToken ? { refreshToken } : undefined,
      { authenticated: false },
    ),
  me: () => apiClient.get<{ user: AuthUser }>("/auth/me"),
};
