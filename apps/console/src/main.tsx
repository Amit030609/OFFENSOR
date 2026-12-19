import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@offensor/design-system/styles/offensor.css";
import "./styles/console.css";
import "./styles/environment.css";
import { AuthProvider } from "./auth.js";
import { App } from "./App.js";

const root = document.getElementById("root");
if (!root) throw new Error("#root not found");
createRoot(root).render(
  <StrictMode>
    <AuthProvider>
      <App />
    </AuthProvider>
  </StrictMode>,
);
