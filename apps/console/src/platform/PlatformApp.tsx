import { useEffect } from "react";
import { useHashRoute, navigate } from "../router.js";
import { ToastProvider, Empty } from "../components/ui.js";
import { PlatformAuthProvider, usePlatformAuth } from "./platformAuth.js";
import { PlatformShell } from "./PlatformShell.js";
import { PlatformLogin, PlatformActivate, PlatformRecover } from "./screens/Auth.js";
import { PlatformDashboard } from "./screens/Dashboard.js";
import { PlatformOrganizations } from "./screens/Organizations.js";
import { PlatformAudit } from "./screens/Audit.js";
import { PlatformModules } from "./screens/Modules.js";
import { PlatformSecurity } from "./screens/Security.js";

// Public (no session) routes within the platform area.
const PUBLIC = new Set(["/platform", "/platform/activate", "/platform/recover"]);

function Inner() {
  const { session } = usePlatformAuth();
  const hash = useHashRoute();
  const path = (hash || "#/platform").replace(/^#/, "") || "/platform";

  useEffect(() => {
    if (!session && !PUBLIC.has(path)) navigate("#/platform");
    if (session && PUBLIC.has(path)) navigate("#/platform/dashboard");
  }, [session, path]);

  // Unauthenticated surface.
  if (!session || PUBLIC.has(path)) {
    if (path === "/platform/activate") return <PlatformActivate />;
    if (path === "/platform/recover") return <PlatformRecover />;
    return <PlatformLogin />;
  }

  // Authenticated surface.
  let screen: JSX.Element;
  switch (path) {
    case "/platform/dashboard": screen = <PlatformDashboard />; break;
    case "/platform/organizations": screen = <PlatformOrganizations />; break;
    case "/platform/audit": screen = <PlatformAudit />; break;
    case "/platform/modules": screen = <PlatformModules />; break;
    case "/platform/security": screen = <PlatformSecurity />; break;
    default:
      screen = (
        <Empty
          title="Page not found"
          hint="That platform page does not exist."
          action={<button className="ofs-btn ofs-btn--primary" onClick={() => navigate("#/platform/dashboard")}>Back to overview</button>}
        />
      );
  }
  return <PlatformShell>{screen}</PlatformShell>;
}

export function PlatformApp() {
  return (
    <PlatformAuthProvider>
      <ToastProvider>
        <Inner />
      </ToastProvider>
    </PlatformAuthProvider>
  );
}
