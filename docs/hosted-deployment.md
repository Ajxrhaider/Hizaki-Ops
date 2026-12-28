# Hosted architecture: work in progress

Hizaki Ops **does not yet have a verified functional hosted deployment**. Earlier Vercel checks reported a 404 and an unavailable backend; current public availability was not independently verified. This document and the experimental schema do not fix hosting. Do not use real customer data or deploy the local server publicly.

## Direction

Use Vercel for the React frontend and an adapted Node.js API, with a dedicated PostgreSQL database from Supabase or Neon. MongoDB Atlas is not a drop-in replacement for the relational schema and transaction semantics. AfeesHost may be an alternative if its plan supports the required runtime and durable PostgreSQL access; its capabilities have not been verified. No provider account or paid tier is assumed. Review provider limits, backups, region and costs before choosing.

The current app is tightly coupled to synchronous `better-sqlite3`, a single in-memory Express session store and a startup-only API. Vite's proxy is only a local development feature. The local server intentionally refuses production mode. A Vercel build of static frontend files does not include a functioning API or persistent database.

## First database foundation

`migrations/postgres/` contains an **experimental PostgreSQL schema** and a customer-activity migration. It has not been applied to a hosted database, connected to the app or reviewed for production. It intentionally creates a separate `hizaki` schema and fails rather than overwrite an existing one. It revokes public schema access and enables RLS with no client policies; the table owner and roles with RLS bypass privileges are not constrained by RLS. Do not give the browser elevated database credentials. No database role or client grants are provisioned by the migration.

The tests run a local PostgreSQL-compatible PGlite engine using synthetic data and cover selected tenant foreign keys, money constraints, transaction rollback and default-deny behavior. They do **not** prove security, test a real managed service, or cover concurrency. PostgreSQL `bigint` values require deliberate serialization to avoid JavaScript precision loss. Invoice line totals, taxes, payment overpayment protection and idempotent replay must be enforced in transactional API code; the schema alone does not do that.

## Before hosting real data

1. Provision a **dedicated** test database, not the Agent Memory or Otaku Sync projects. Choose and approve a provider, region, access controls and budget; never paste secrets into chat or commit them to Git.
2. Implement asynchronous PostgreSQL repositories and serverless-safe connection pooling; port every SQLite workflow and audit write. Add concurrency tests, especially simultaneous payments, replay and rollback. Use integer minor units throughout.
3. Implement secure server-side authentication, durable sessions and explicit authorization for every route; protect owner bootstrap and invites. Do not rely on hidden UI, the table owner role, or in-memory state for authorization/rate limiting. Review CSRF, cookies, TLS, headers and credential recovery.
4. Configure Vercel build output (`dist/client`), SPA routing and API handlers without rewriting API failures to the SPA. Configure secrets only in the provider's environment settings, with preview and production isolated. Existing local data must not be silently copied.
5. Test end-to-end on an isolated preview with synthetic data: customer lifecycle, tenant isolation, permission bypass, deployment restart, concurrent billing and recovery. Set up encrypted backups, restore drills, monitoring and a written data-retention plan.
6. Design a separate, opt-in, validated SQLite-to-PostgreSQL import with backups and reconciliation before considering any local data migration. Do not reset or overwrite existing data.

Only after the above and appropriate security review should a public deployment or real customer data be considered. Production access controls and operational readiness remain unverified.

For the separately proposed cPanel test, see [cPanel test plan](cpanel-test-plan.md). This is not an authorization to deploy or alter DNS.
