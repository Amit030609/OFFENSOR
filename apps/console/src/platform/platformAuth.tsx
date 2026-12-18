import { createContext, useContext, useState, useCallback, type ReactNode } from "react";
import {
  platformApi,
  loadPlatformSession,
  savePlatformSession,
  clearPlatformSession,
  type PlatformSession,
  type LoginOutcome,
} from "./platformClient.js";

interface PlatformAuthState {
  session: PlatformSession | null;
  login: (email: string, password: string, mfaCode?: string) => Promise<LoginOutcome>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const Ctx = createContext<PlatformAuthState | null>(null);

export function PlatformAuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<PlatformSession | null>(() => loadPlatformSession());

  const login = useCallback(async (email: string, password: string, mfaCode?: string) => {
    const outcome = await platformApi.login(email, password, mfaCode);
    if (outcome.kind === "authenticated") {
      savePlatformSession(outcome.session);
      setSession(outcome.session);
    }
    return outcome;
  }, []);

  const logout = useCallback(async () => {
    try {
      await platformApi.logout();
    } catch {
      /* best effort */
    }
    clearPlatformSession();
    setSession(null);
    window.location.hash = "#/platform";
  }, []);

  // Re-pull the admin profile (e.g. after enrolling MFA) to keep flags current.
  const refresh = useCallback(async () => {
    const current = loadPlatformSession();
    if (!current) return;
    try {
      const me = await platformApi.me();
      const updated: PlatformSession = { ...current, mfaEnabled: me.mfaEnabled, displayName: me.displayName, isFounder: me.isFounder };
      savePlatformSession(updated);
      setSession(updated);
    } catch {
      /* ignore; session may have expired and will be handled on next call */
    }
  }, []);

  return <Ctx.Provider value={{ session, login, logout, refresh }}>{children}</Ctx.Provider>;
}

export function usePlatformAuth(): PlatformAuthState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("usePlatformAuth must be used within PlatformAuthProvider");
  return ctx;
}
