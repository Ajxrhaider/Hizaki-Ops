# Hizaki Ops

Hizaki Ops is an independent CRM/ERP in early development. This iteration provides a **local-only prototype**, not a production-ready platform. Use synthetic data only. Do not expose it to untrusted users or store real customer data.

## Current workflows

Create an owner account for a local Hizaki Labs workspace, sign in, create and convert leads to customers, add customer notes and follow-ups, create and complete customer engagements, create and resolve support tickets, and view workspace counts and recent audited actions. Search filters the records already loaded in the browser. The billing page can issue single-line test invoices linked to customer engagements and record partial or full payment entries. The separate estimator remains stateless. No payment is collected or transferred.

The server scopes queries to the signed-in user's organization, validates inputs, uses CSRF tokens and logs the implemented business changes. These are early controls, not an independent security review. Owners can create one-time, 24-hour invitations for read-only viewers. Viewers can see all operational and billing data but cannot change it. Invitations are not emailed; share the displayed code privately. Owners can deactivate viewers, invalidating existing sessions. Granular roles, password reset, durable session storage, production-grade rate limiting and session hardening remain unfinished. Sessions are stored in process memory and expire on restart. Local SQLite is not the intended production database. The server deliberately refuses `NODE_ENV=production`.

## Local development

Requirements: Node.js 22+, npm and a system capable of installing the `better-sqlite3` native dependency. No paid services or credentials are needed.

```sh
npm ci
npm run dev
```

After pulling updates, stop the server and run `npm ci` again before restarting. It replaces `node_modules` to match the lockfile; it does **not** delete the SQLite database or your project files. The startup preflight reports missing or mismatched direct dependencies without installing anything.

Open the Vite address shown (normally http://localhost:5173). Use “First-time setup” to create your own test owner account with a valid email address and a password of at least 12 characters (maximum 72 UTF-8 bytes); there are no default credentials. Only the first signup in a new database creates a workspace. An owner can invite read-only viewers from Team; invitees use “Accept invitation” with the same email and code. Existing independent workspaces remain separate and are not merged or renamed; their owners can still sign in. The API listens on loopback port 4317 by default and Vite proxies `/api` to it. Ports 3000 and 3001 are not used by Hizaki Ops. Vite's development preview is not a secure deployment. The SQLite file defaults to `hizaki-ops.sqlite` in the project root. You may set `DATABASE_FILE` to a dedicated local path. To use another API port, start both services together with `HIZAKI_API_PORT=4318 npm run dev`; the API and Vite proxy use the same value. Ports 3000 and 3001 are reserved and rejected. The old `PORT` setting is not used. The database file and associated WAL/SHM files contain sensitive information; keep them private and out of Git. Startup applies pending SQLite migrations through schema version 18 and never intentionally resets existing data. Back up any data before upgrading; use only synthetic data in this prototype. Migration SQL is in `migrations/`. No seed data is installed.

## Checks

```sh
npm run typecheck
npm test
npm run test:browser
npm run build
npm run check:build-output
npm audit --audit-level=high
```

Browser tests use headless Chromium and require its platform libraries, including NSS and NSPR. The build creates `dist/client` and `dist/server`; `npm start` starts only the development API, not a production application or a frontend server. If you see `Cannot find package` or Vite cannot resolve an import after an update, stop the server and run `npm ci` from the repository root, then retry `npm run dev`. If installation fails, check Node/npm, native build prerequisites and registry access. If a port is occupied, stop the conflicting process.

## Limitations and roadmap

Invoice corrections/voids, multiple line items in the UI, production-grade billing, richer CRM and task workflows, member reactivation and more granular role administration, contract uploads, provider adapters, production PostgreSQL migrations, backups and restore verification, production deployment, accessibility and security review are still required. No production backup/restore procedure or deployment is offered yet. Do not reset or overwrite real data. See the [architecture plan](docs/architecture.md). Optional future accounts could support hosting, managed database, private document storage, email or AI; none are needed for the local prototype.

## License

[MIT](LICENSE). Dependencies have their own licenses.

### Hizaki Labs workstreams

The Workstreams area organizes local work orders into technical services, creative production, web/software, games, content, and emerging ventures (planning only). Create a customer and engagement first, then create a work order, add/check tasks and change its status. These are shared planning tools, not specialized device management, media production, deployment, AI or PC-building integrations. No files or credentials should be entered; use synthetic data only. Emerging categories do not imply current service availability.

Schema version 3 adds work orders and task checklists. Back up the database before upgrading; migrations do not intentionally reset existing data.

Schema version 4 adds team invitations and an authoritative access role. The legacy users.role column remains for migration compatibility and is not used for authorization; do not edit the database directly. Viewer access includes billing data. Owners can deactivate viewers, but reactivation is not yet implemented.

Schema version 5 safely adds a missing team activation column to early version 4 development databases, if needed. It preserves existing accounts and records.

## Hosted deployment status

The Vercel URL is not currently a working application. A separate PostgreSQL schema and offline tests are an experimental foundation only; no hosted backend or database is connected. See [hosted architecture and outstanding work](docs/hosted-deployment.md).

Customer notes and follow-ups are local prototype records visible to workspace viewers. Due dates are informational only; no notification is sent. Schema version 6 adds these records without resetting existing data.

### Service-specific tools

Technical bench records device/equipment, reported issue and a manually chosen service stage for technical work orders. Creative studio records a deliverable, brief and manually chosen production stage for creative work orders. Create a customer engagement and the corresponding work order first. Both tools use revisions to reject stale saves; they do not access devices, transfer files, request approval or send notifications. The prototype is for synthetic data only. Schema version 7 adds these records; back up your database before upgrading.

### Follow-up queue

The Follow-ups page lists customer follow-ups, with search, open/completed/overdue filters and a link back to customer details. Owners can reopen a completed follow-up from the queue or customer details; the transition is audited. Overdue status uses the viewing device’s local calendar date; refresh for current data. No reminders or notifications are sent. Schema version 8 adds an index only; back up before upgrading.

### Simulated inbox

Owners can view fixed synthetic messages and manually associate them with an existing request and/or work order. Granted viewers can read individual synthetic mailboxes but cannot link. This does not connect to a mailbox, create requests, change leads, receive or send email, or support offline sync. Message text is displayed as plain text. SQLite migrations add organization-scoped mock links and revision tracking; back up before upgrading. See [mail plan](docs/mail-plan.md) for the temporary permission model, future AfeesHost testing and outstanding desktop/mobile, offline and group-mail work.

### Request and synthetic mailbox prototypes

Service requests are separate intake records: owners can create them and workspace viewers can read them. Owners can explicitly link an existing customer and create one engagement; existing leads and customers are not changed. Only synthetic data should be used. Owners may grant active viewers read and inert simulated send-as flags independently for each of two fictional mailboxes; owners retain access, and viewers cannot link messages or send mail. Deactivation revokes all synthetic mailbox grants; they must be granted again after any future reactivation. No real mailbox is connected.

SQLite migrations through 18 apply automatically at startup; migration 12 removes synthetic mailbox grants for inactive users. Stop the app and use a SQLite-aware backup including WAL state, then verify restoration to a separate path before opening a real database with a newer version. Older versions reject newer databases. Restoring a snapshot discards subsequent writes; do not run mixed versions against one database.

For a candid security review, offline and provider-test gates, and remaining limitations, see [operations roadmap](docs/operations-roadmap.md).

The local synthetic mail module is optional: set `HIZAKI_MOCK_MAIL=off` in the process environment before starting the API to disable its routes and navigation. Data remains intact. It is not a standalone application and has no real transport; see [mail module boundaries](docs/mail-plan.md).

For proposed release gates and a backup/restore drill, see [production readiness](docs/production-readiness.md). No real database upgrade is authorized by this plan.

For the proposed, approval-gated AfeesHost test workflow and current blockers, see [cPanel test plan](docs/cpanel-test-plan.md). Do not expose the current local-only server.
