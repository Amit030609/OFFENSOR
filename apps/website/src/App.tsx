import { useEffect } from "react";
import { LocationProvider, useLocation } from "./site/router.js";
import { Shell } from "./components/Shell.js";
import { matchRoute } from "./site/routes.js";
import { SITE } from "./content/site.js";
import { trackPageview } from "./lib/analytics.js";

function Routed() {
  const { path } = useLocation();
  const route = matchRoute(path);

  // Keep the document head in step on client-side navigation. (Build-time
  // prerender sets the initial head for crawlers; this handles SPA nav.)
  useEffect(() => {
    document.title = route.meta.title;
    const setMeta = (selector: string, attr: string, value: string) => {
      let el = document.head.querySelector<HTMLElement>(selector);
      if (!el) {
        el = document.createElement(selector.startsWith("link") ? "link" : "meta");
        document.head.appendChild(el);
      }
      el.setAttribute(attr, value);
      return el;
    };
    const desc = document.head.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (desc) desc.setAttribute("content", route.meta.description);
    const canonical = setMeta('link[rel="canonical"]', "href", `${SITE.baseUrl}${path === "/" ? "" : path}`);
    canonical.setAttribute("rel", "canonical");
    trackPageview(path);
  }, [path, route]);

  return <Shell>{route.element}</Shell>;
}

export function App({ path }: { path?: string }) {
  return (
    <LocationProvider {...(path !== undefined ? { path } : {})}>
      <Routed />
    </LocationProvider>
  );
}
