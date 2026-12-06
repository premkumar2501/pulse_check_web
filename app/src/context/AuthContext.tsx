import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { apiClient } from "../lib/apiClient";
import { authApi, type AuthUser } from "../lib/authApi";
import { AuthContext } from "./auth-context";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(() => Boolean(apiClient.getTokens()));

  useEffect(() => {
    const handleExpiredSession = () => {
      apiClient.clearTokens();
      setUser(null);
      setLoading(false);
    };
    window.addEventListener("pulse-check-auth-expired", handleExpiredSession);
    return () => {
      window.removeEventListener(
        "pulse-check-auth-expired",
        handleExpiredSession,
      );
    };
  }, []);

  useEffect(() => {
    if (!apiClient.getTokens()) return;

    let active = true;
    authApi
      .me()
      .then(({ user: currentUser }) => {
        if (active) setUser(currentUser);
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const signIn = useCallback(
    (
      currentUser: AuthUser,
      tokens: { accessToken: string; refreshToken: string },
    ) => {
      apiClient.setTokens(tokens);
      setUser(currentUser);
    },
    [],
  );

  const signOut = useCallback(async () => {
    const tokens = apiClient.getTokens();
    try {
      await authApi.logout(tokens?.refreshToken);
    } finally {
      apiClient.clearTokens();
      setUser(null);
    }
  }, []);

  const value = useMemo(
    () => ({ user, loading, signIn, signOut }),
    [user, loading, signIn, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
