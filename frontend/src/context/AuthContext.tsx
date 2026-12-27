import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { z } from "zod";
import { AUTH_STORAGE_KEY } from "../lib/api-client";
import { authApi } from "../services/api";
import type { AuthSession, User } from "../types/api";

const sessionSchema = z.object({
  token: z.string().min(1),
  user: z.object({
    id: z.string(),
    name: z.string(),
    email: z.string(),
    role: z.enum(["FAN", "ADMIN"]),
  }),
});

type AuthContextValue = {
  user: User | null;
  isReady: boolean;
  login(input: { email: string; password: string }): Promise<void>;
  signup(input: { name: string; email: string; password: string }): Promise<void>;
  logout(): void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function readStoredSession(): AuthSession | null {
  try {
    const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = sessionSchema.safeParse(JSON.parse(raw));
    if (parsed.success) return parsed.data;
  } catch {
    window.localStorage.removeItem(AUTH_STORAGE_KEY);
  }
  window.localStorage.removeItem(AUTH_STORAGE_KEY);
  return null;
}

function saveSession(session: AuthSession | null): void {
  if (session) {
    window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
  } else {
    window.localStorage.removeItem(AUTH_STORAGE_KEY);
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(readStoredSession);
  const [isReady, setIsReady] = useState(() => !readStoredSession());

  const updateSession = useCallback((next: AuthSession | null) => {
    saveSession(next);
    setSession(next);
  }, []);

  useEffect(() => {
    let active = true;
    const stored = readStoredSession();
    if (!stored) {
      setIsReady(true);
      return () => {
        active = false;
      };
    }

    setIsReady(false);
    void authApi
      .me()
      .then((user) => {
        if (active) updateSession({ ...stored, user });
      })
      .catch(() => {
        if (active) updateSession(null);
      })
      .finally(() => {
        if (active) setIsReady(true);
      });

    return () => {
      active = false;
    };
  }, [updateSession]);

  useEffect(() => {
    const handleExpired = () => updateSession(null);
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== AUTH_STORAGE_KEY) return;
      if (!event.newValue) {
        setSession(null);
        return;
      }
      try {
        const parsed = sessionSchema.safeParse(JSON.parse(event.newValue));
        setSession(parsed.success ? parsed.data : null);
      } catch {
        setSession(null);
      }
    };
    window.addEventListener("krikbuzz:auth-expired", handleExpired);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener("krikbuzz:auth-expired", handleExpired);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const login = useCallback(
    async (input: { email: string; password: string }) => {
      updateSession(await authApi.login(input));
      setIsReady(true);
    },
    [updateSession],
  );

  const signup = useCallback(
    async (input: { name: string; email: string; password: string }) => {
      updateSession(await authApi.signup(input));
      setIsReady(true);
    },
    [updateSession],
  );

  const logout = useCallback(() => updateSession(null), [updateSession]);

  const value = useMemo(
    () => ({
      user: session?.user ?? null,
      isReady,
      login,
      signup,
      logout,
    }),
    [session, isReady, login, signup, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider.");
  return context;
}
