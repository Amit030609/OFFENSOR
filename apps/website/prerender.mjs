/**
 * Static prerender: turn the built SPA into one real HTML file per route so the
 * site is fully crawlable and fast on first paint. Runs after the client build
 * (dist/client) and the SSR build (dist/server).
 *
 *   1. read the built client index.html as a template
 *   2. render each route to static HTML + per-route <head>
 *   3. write dist/client/<route>/index.html (and index.html for "/")
 *   4. emit 404.html, sitemap.xml and robots.txt
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const clientDir = resolve(root, "dist/client");
const serverEntry = resolve(root, "dist/server/entry-server.js");

const BASE_URL = "https://offensor.com";

const template = readFileSync(join(clientDir, "index.html"), "utf8");
const { render, allPaths } = await import(serverEntry);

function pageFor(path) {
  const { html, head } = render(path);
  return template.replace("<!--app-head-->", head).replace("<!--app-html-->", html);
}

function outFile(path) {
  if (path === "/") return join(clientDir, "index.html");
  const dir = join(clientDir, path.replace(/^\//, ""));
  mkdirSync(dir, { recursive: true });
  return join(dir, "index.html");
}

const paths = allPaths();
for (const path of paths) {
  const file = outFile(path);
  writeFileSync(file, pageFor(path), "utf8");
  console.log(`  prerendered ${path} -> ${file.replace(clientDir + "/", "")}`);
}

// SPA 404 for static hosts (Cloudflare Pages serves 404.html on misses).
writeFileSync(join(clientDir, "404.html"), pageFor("/__not_found__"), "utf8");
console.log("  prerendered 404.html");

// sitemap.xml
const now = new Date().toISOString().slice(0, 10);
function priorityFor(p) {
  if (p === "/") return "1.0";
  if (p === "/platform" || p === "/contact") return "0.9";
  // Top-level hubs and headline pages.
  if (["/solutions", "/industries", "/technology", "/ai", "/security", "/integrations", "/partners", "/resources", "/company"].includes(p)) return "0.8";
  // Detail pages (products, individual solutions and industries).
  return "0.7";
}
const urls = paths
  .map((p) => {
    const loc = `${BASE_URL}${p === "/" ? "" : p}`;
    return `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${now}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>${priorityFor(p)}</priority>\n  </url>`;
  })
  .join("\n");
writeFileSync(
  join(clientDir, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
  "utf8",
);
console.log("  wrote sitemap.xml");

// robots.txt
writeFileSync(
  join(clientDir, "robots.txt"),
  `User-agent: *\nAllow: /\n\nSitemap: ${BASE_URL}/sitemap.xml\n`,
  "utf8",
);
console.log("  wrote robots.txt");

console.log(`\nPrerendered ${paths.length} routes.`);
