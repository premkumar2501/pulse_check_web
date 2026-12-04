import { createContext } from "react";
import type { AuthUser } from "../lib/authApi";

export interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  signIn: (
    user: AuthUser,
    tokens: { accessToken: string; refreshToken: string },
  ) => void;
  signOut: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);
