-- Offensor — database bootstrap (idempotent).
-- Creates the two runtime roles and the two databases the platform expects.
--   offensor_owner : owns the schema, runs migrations (NOT superuser)
--   offensor_app   : runtime role to which RLS applies (NOT superuser, NOT BYPASSRLS)
-- Run as a superuser (e.g. postgres). Passwords are supplied as psql vars:
--   psql -v owner_pw='...' -v app_pw='...' -f scripts/db/bootstrap.sql
-- These are LOCAL/CI credentials only — never real secrets, never committed with values.

\set ON_ERROR_STOP on

-- Roles (idempotent). psql interpolates :'owner_pw' / :'app_pw' as quoted
-- literals OUTSIDE any dollar-quote; format() assembles the statement; \gexec runs it.
SELECT format('CREATE ROLE offensor_owner LOGIN PASSWORD %L NOSUPERUSER NOBYPASSRLS CREATEDB', :'owner_pw')
 WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'offensor_owner')\gexec
SELECT format('ALTER ROLE offensor_owner WITH PASSWORD %L', :'owner_pw')
 WHERE EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'offensor_owner')\gexec

SELECT format('CREATE ROLE offensor_app LOGIN PASSWORD %L NOSUPERUSER NOBYPASSRLS', :'app_pw')
 WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'offensor_app')\gexec
SELECT format('ALTER ROLE offensor_app WITH PASSWORD %L', :'app_pw')
 WHERE EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'offensor_app')\gexec

-- Databases, owned by offensor_owner (so the owner has CREATE on schema public in PG16).
SELECT 'CREATE DATABASE offensor OWNER offensor_owner'
 WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'offensor')\gexec
SELECT 'CREATE DATABASE offensor_test OWNER offensor_owner'
 WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'offensor_test')\gexec

-- Let the app role connect; table/column privileges are granted by the migrations.
GRANT CONNECT ON DATABASE offensor      TO offensor_app;
GRANT CONNECT ON DATABASE offensor_test TO offensor_app;
