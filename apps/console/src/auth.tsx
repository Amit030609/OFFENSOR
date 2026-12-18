import { createContext, useContext, useState, useCallback, useEffect, type ReactNode } from "react";
import { api, loadSession, saveSession, clearSession, type Session, type LoginResult } from "./api.js";

interface AuthState {
  session: Session | null;
  /** True after a session expired or was revoked mid-use, for a gentle notice. */
  expired: boolean;
  clearExpired: () => void;
  login: (email: string, password: string, orgId?: string, mfaCode?: string) => Promise<LoginResult>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(() => loadSession());
  const [expired, setExpired] = useState(false);

  const login = useCallback(async (email: string, password: string, orgId?: string, mfaCode?: string) => {
    const result = await api.login(email, password, orgId, mfaCode);
    if (result.kind === "authenticated") {
      setExpired(false);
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

  // A session that expires or is revoked mid-use surfaces as a 401 on an
  // authenticated call; the api client dispatches this event. Clear local state
  // and route to sign-in with a notice, rather than leaving the user on a broken
  // screen. Guard with a session check so duplicate events do nothing.
  useEffect(() => {
    function onExpired() {
      clearSession();
      setSession((s) => {
        if (s) setExpired(true);
        return null;
      });
      if (!window.location.hash.startsWith("#/login")) window.location.hash = "#/login";
    }
    window.addEventListener("offensor:session-expired", onExpired);
    return () => window.removeEventListener("offensor:session-expired", onExpired);
  }, []);

  const clearExpired = useCallback(() => setExpired(false), []);

  return (
    <AuthContext.Provider value={{ session, expired, clearExpired, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
