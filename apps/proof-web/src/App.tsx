import { useEffect } from "react";
import { useAuth } from "./auth.js";
import { useHashRoute, matchFirst, navigate, type Route } from "./router.js";
import { Shell } from "./components/Shell.js";
import { Login } from "./screens/Login.js";
import { Overview } from "./screens/Overview.js";
import { Repository } from "./screens/Repository.js";
import { EvidenceDetail } from "./screens/EvidenceDetail.js";
import { Score } from "./screens/Score.js";
import { Mapping } from "./screens/Mapping.js";
import { Exports } from "./screens/Exports.js";
import { Keys } from "./screens/Keys.js";

const ROUTES: Route[] = [
  { path: "/", render: () => <Overview /> },
  { path: "/evidence", render: () => <Repository /> },
  { path: "/evidence/:id", render: (p) => <EvidenceDetail id={p.id!} /> },
  { path: "/score", render: () => <Score /> },
  { path: "/mapping", render: () => <Mapping /> },
  { path: "/exports", render: () => <Exports /> },
  { path: "/keys", render: () => <Keys /> },
];

export function App() {
  const { session } = useAuth();
  const hash = useHashRoute();

  useEffect(() => {
    if (!session && !hash.startsWith("#/login")) navigate("#/login");
    if (session && hash.startsWith("#/login")) navigate("#/");
  }, [session, hash]);

  if (!session || hash.startsWith("#/login")) return <Login />;

  const match = matchFirst(ROUTES, hash);
  return <Shell>{match ? match.route.render(match.params) : <NotFound />}</Shell>;
}

function NotFound() {
  return (
    <div className="ofs-card" style={{ textAlign: "center", padding: "var(--ofs-sp-8)" }}>
      <div className="ofs-h2">Page not found</div>
      <p className="ofs-muted">That view doesn't exist.</p>
      <a className="ofs-btn ofs-btn--primary ofs-btn--sm" href="#/">Back to overview</a>
    </div>
  );
}
