import { StrictMode } from "react";
import { hydrateRoot } from "react-dom/client";
import "@offensor/design-system/styles/fonts.css";
import "@offensor/design-system/styles/tokens.css";
import "./styles/site.css";
import "./styles/foundation.css";
import { App } from "./App.js";

const root = document.getElementById("root");
if (root) {
  hydrateRoot(
    root,
    <StrictMode>
      <App />
    </StrictMode>,
  );
  // Enable JS-only enhancements (reveal-on-scroll) only after hydration, so
  // prerendered content is never briefly hidden on load.
  requestAnimationFrame(() => document.documentElement.classList.remove("no-js"));
}
