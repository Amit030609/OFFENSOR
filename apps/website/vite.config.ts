import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The public website is a static, prerendered React app. In dev it serves the
// client SPA; `build` produces a client bundle and an SSR bundle, and
// `prerender.mjs` emits one static HTML file per route for SEO.
const apiTarget = process.env.OFFENSOR_API_URL ?? "http://127.0.0.1:8080";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 4175,
    strictPort: true,
    proxy: {
      "/api": {
        target: apiTarget,
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api/, ""),
      },
    },
  },
});
