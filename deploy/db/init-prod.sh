#!/usr/bin/env bash
# Runs ONCE inside the Postgres container on first initialisation (via
# /docker-entrypoint-initdb.d). Creates the two non-superuser roles the platform
# requires and grants the app role CONNECT. The application database itself is
# created by the image from POSTGRES_DB (owned by POSTGRES_USER); here we create
# the least-privilege roles and hand schema ownership to offensor_owner.
#
# Passwords come from the environment (compose / secrets), never baked in:
#   OFFENSOR_DB_OWNER_PASSWORD, OFFENSOR_DB_APP_PASSWORD
set -euo pipefail

: "${OFFENSOR_DB_OWNER_PASSWORD:?OFFENSOR_DB_OWNER_PASSWORD is required}"
: "${OFFENSOR_DB_APP_PASSWORD:?OFFENSOR_DB_APP_PASSWORD is required}"
DB_NAME="${OFFENSOR_DB_NAME:-offensor}"

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'offensor_owner') THEN
    CREATE ROLE offensor_owner LOGIN PASSWORD '${OFFENSOR_DB_OWNER_PASSWORD}' NOSUPERUSER NOBYPASSRLS CREATEDB;
  ELSE
    ALTER ROLE offensor_owner WITH PASSWORD '${OFFENSOR_DB_OWNER_PASSWORD}';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'offensor_app') THEN
    CREATE ROLE offensor_app LOGIN PASSWORD '${OFFENSOR_DB_APP_PASSWORD}' NOSUPERUSER NOBYPASSRLS;
  ELSE
    ALTER ROLE offensor_app WITH PASSWORD '${OFFENSOR_DB_APP_PASSWORD}';
  END IF;
END
\$\$;

-- Hand the application database and its public schema to offensor_owner so it
-- can create objects and run migrations (PG16: CREATE on schema public is not
-- granted to non-owners by default).
ALTER DATABASE ${DB_NAME} OWNER TO offensor_owner;
GRANT CONNECT ON DATABASE ${DB_NAME} TO offensor_app;
\connect ${DB_NAME}
ALTER SCHEMA public OWNER TO offensor_owner;
GRANT USAGE ON SCHEMA public TO offensor_app;
SQL

echo "[init-prod] offensor_owner / offensor_app roles ready on ${DB_NAME}."
