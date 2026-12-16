import { createContext, useContext, useState, useCallback, type ReactNode } from "react";
import { api, loadSession, saveSession, clearSession, type Session, type LoginResult } from "./api.js";

interface AuthState {
  session: Session | null;
  login: (email: string, password: string, orgId?: string) => Promise<LoginResult>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(() => loadSession());

  const login = useCallback(async (email: string, password: string, orgId?: string) => {
    const result = await api.login(email, password, orgId);
    if (result.kind === "authenticated") {
      saveSession(result.session);
      setSession(result.session);
    }
    return result;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      /* best effort; clear locally regardless */
    }
    clearSession();
    setSession(null);
    window.location.hash = "#/login";
  }, []);

  return <AuthContext.Provider value={{ session, login, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
