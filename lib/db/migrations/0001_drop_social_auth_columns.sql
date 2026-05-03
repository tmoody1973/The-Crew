-- Drop unused social-auth columns from the users table (Task #43).
--
-- Task #41 removed all Apple/Google sign-in code paths but left these
-- columns to avoid a destructive migration. Now that no code reads or
-- writes them, drop them outright. There were no indexes or unique
-- constraints declared on either column, so this is a pure column drop.
--
-- This project uses `drizzle-kit push` (see lib/db/package.json) rather
-- than a managed migrations runner; this file is kept as a durable,
-- reviewable record of the schema change applied via `pnpm push-force`.
-- It is also safe to run by hand against any environment that still has
-- the columns:
--
--   psql "$DATABASE_URL" -f lib/db/migrations/0001_drop_social_auth_columns.sql

ALTER TABLE "users" DROP COLUMN IF EXISTS "auth_provider";
ALTER TABLE "users" DROP COLUMN IF EXISTS "auth_subject";
