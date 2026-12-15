/**
 * Entry point: start the API gateway. Reads PORT (default 8080). The session
 * signing key should be provided via OFFENSOR_SESSION_SIGNING_KEY in anything
 * but local dev.
 */

import { buildApp } from "./app.js";

const port = Number(process.env.PORT ?? 8080);
const { server } = buildApp();

server.listen(port, () => {
  console.log(`[api] listening on :${port}`);
});

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    server.close(() => process.exit(0));
  });
}
