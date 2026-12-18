# OFFENSOR — production image.
#
# One image, one origin: Caddy serves the built customer console (static SPA)
# and reverse-proxies /api/* to the Node API running in the same container.
# The API role (offensor_app) serves requests under FORCE row-level security;
# migrations run on the owner role at container start. Build context = repo root.
#
#   docker build -f deploy/Dockerfile -t offensor:local .

# ---------- build stage ----------
FROM node:22-bookworm-slim AS build
WORKDIR /app
ENV CI=true
RUN corepack enable
# Optional: trust additional CA certificates during the build (a corporate or
# egress proxy). Drop .crt files into deploy/ca/ — none by default, so this is a
# no-op in a normal environment. The bundle always includes the system roots, so
# NODE_EXTRA_CA_CERTS is valid whether or not extra certs are present. Only the
# build stage trusts these; the runtime image is unaffected.
COPY deploy/ca/ /usr/local/share/extra-ca/
# NODE_EXTRA_CA_CERTS is merged with Node's built-in roots, so the bundle holds
# only the extra certs (empty when none are supplied — a harmless build-time note).
RUN cat /usr/local/share/extra-ca/*.crt > /usr/local/share/extra-ca/bundle.pem 2>/dev/null; \
    [ -f /usr/local/share/extra-ca/bundle.pem ] || : > /usr/local/share/extra-ca/bundle.pem
ENV NODE_EXTRA_CA_CERTS=/usr/local/share/extra-ca/bundle.pem
# Install deps first (better layer caching) …
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml tsconfig.base.json ./
COPY packages ./packages
COPY services ./services
COPY apps ./apps
# Operator scripts (platform bootstrap, recovery) ship in the image so the
# founder can mint the first Super Admin in production (e.g. `fly ssh console`).
COPY scripts ./scripts
RUN pnpm install --frozen-lockfile
# … then build every workspace package (API dists + console static bundle).
RUN pnpm -r build

# ---------- runtime stage ----------
FROM node:22-bookworm-slim AS run
WORKDIR /app
ENV NODE_ENV=production
# API listens internally; Caddy is the public port.
ENV PORT=8081
# Caddy binary from the official image (no apt repo needed).
COPY --from=caddy:2 /usr/bin/caddy /usr/bin/caddy
# The built workspace (node_modules with pnpm layout, dists, migrations SQL).
COPY --from=build /app /app
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY deploy/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh
EXPOSE 8080
# Liveness at the edge: Caddy proxies /api/health to the Node API.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:8080/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
