/**
 * Entry point: start the API gateway. Reads PORT (default 8080). The session
 * signing key should be provided via OFFENSOR_SESSION_SIGNING_KEY in anything
 * but local dev. Logs are structured JSON on stdout (see @offensor/observability).
 */

import { buildApp } from "./app.js";

const port = Number(process.env.PORT ?? 8080);
const { server, services } = buildApp();

server.listen(port, () => {
  services.logger.info("api listening", { port, pid: process.pid, node: process.version });
});

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    services.logger.info("shutting down", { signal: sig });
    server.close(() => process.exit(0));
  });
}
