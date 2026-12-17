/**
 * A tiny, dependency-free, SSR-safe router.
 *
 * On the server the current path is injected via <LocationProvider path>. On the
 * client it reads window.location and intercepts same-origin <Link> clicks for
 * instant navigation, falling back to a normal anchor when JS is unavailable —
 * which keeps every page a real, crawlable URL.
 */
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
  type MouseEvent,
} from "react";

interface LocationState {
  path: string;
  navigate: (to: string) => void;
}

const LocationContext = createContext<LocationState>({
  path: "/",
  navigate: () => {},
});

function normalise(path: string): string {
  if (!path) return "/";
  // strip query/hash for route matching; keep trailing-slash-free canonical form
  const clean = path.split("?")[0]!.split("#")[0]!;
  if (clean.length > 1 && clean.endsWith("/")) return clean.slice(0, -1);
  return clean || "/";
}

export function LocationProvider(props: { path?: string; children: ReactNode }) {
  const initial = normalise(
    props.path ?? (typeof window !== "undefined" ? window.location.pathname : "/"),
  );
  const [path, setPath] = useState(initial);

  useEffect(() => {
    const onPop = () => setPath(normalise(window.location.pathname));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const navigate = (to: string) => {
    const next = normalise(to);
    if (typeof window !== "undefined") {
      window.history.pushState({}, "", to);
      window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
    }
    setPath(next);
  };

  return (
    <LocationContext.Provider value={{ path, navigate }}>
      {props.children}
    </LocationContext.Provider>
  );
}

export function useLocation(): LocationState {
  return useContext(LocationContext);
}

export function Link(props: {
  to: string;
  children: ReactNode;
  className?: string;
  onNavigate?: () => void;
  "aria-label"?: string;
}) {
  const { navigate, path } = useLocation();
  const target = normalise(props.to);
  const isCurrent = target === path;

  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    // let modified clicks and new-tab behave natively
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
      return;
    }
    e.preventDefault();
    navigate(props.to);
    props.onNavigate?.();
  };

  return (
    <a
      href={props.to}
      className={props.className}
      onClick={onClick}
      aria-current={isCurrent ? "page" : undefined}
      aria-label={props["aria-label"]}
    >
      {props.children}
    </a>
  );
}
