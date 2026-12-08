-- Local development only. Creates the runtime role and the test database.
-- The runtime role cannot bypass RLS and does not own tables (see ADR 0005).
CREATE ROLE agp_app LOGIN PASSWORD 'agp_app_dev' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
CREATE DATABASE agp_test OWNER agp_owner;
GRANT CONNECT ON DATABASE agp TO agp_app;
GRANT CONNECT ON DATABASE agp_test TO agp_app;
