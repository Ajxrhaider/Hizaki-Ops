# Hizaki Ops: proposed architecture and delivery plan

Status: proposed production architecture. The current implementation is a local-only SQLite and in-memory session prototype, not a production-readiness claim. See README for implemented workflows and limitations.

## Product boundary

Hizaki Ops is an independent product. The Voix ERP, OtakuSync and Hizaki Labs repositories were inspected for ideas and visual language only; the product must not depend on or modify their installations. No reference code, customer data or secrets are incorporated. The provided `Samples/contract-clear-ai` README describes informational issue-spotting, verification of quotations against source text, and a clear human-review / not-legal-advice boundary. These are design inputs, not evidence of compliance or permission to copy code. The direct upstream repository previously returned HTTP 403. The samples are present on the remote default branch but were not in this checkout.

## Architecture

A TypeScript React application and a Node.js HTTP API will share validation contracts, but authorization must happen on the server. Use a relational database with versioned migrations; PostgreSQL is the production target, and a local PostgreSQL instance should require no paid provider. Each tenant-owned row carries an organization identifier. Authenticated membership, never a client-provided role, determines the organization and permissions; all reads, writes and related-record lookups must be tenant scoped. Composite constraints should prevent cross-tenant relationships. Business changes and their audit entries should commit together.

Authentication should use a maintained session/authentication library, with random secrets configured by the operator, secure HTTP-only cookies, CSRF protection for state-changing requests, session expiry and revocation, login throttling and no default production credentials. Roles need distinct read and write permissions, checked on every endpoint. Protect sensitive data in logs and error responses. Test against two independently created organizations and users with different roles.

The intended central flow starts with a client request and can deliberately connect to a customer, engagement, work order, invoice, payment and support ticket. Existing lead records remain accessible without forced conversion. Optional mail must not be a dependency of core workflows. Monetary values use integer minor units (or exact database decimals where appropriate), an explicit currency and defined rounding; invoice totals and outstanding balances are computed on the server. Payment recording must be transactional, reject invalid or excessive payments, and handle duplicate requests safely. This does not assert accounting or tax compliance.

External services belong behind adapters, with local mock implementations and honest connection status. No automatic offline reconciliation of payments, permissions or other high-risk writes. For any future sync, document stale data, retry limits, idempotency and manual conflict resolution. Contract documents require tenant-scoped access, size/type limits, private storage and a retention/deletion policy. AI analysis, if later implemented, must be optional, provider-configurable, evidence-linked, clearly uncertain and reviewed by a human; it is not legal advice.

## Design direction

Hizaki Labs' `styles/global.css`, `styles/editorial.css`, and `tailwind.config.js` identify indigo `#6366f1`, darker indigo `#4f46e5`, navy `#0f172a`, emerald `#10b981`, lavender `#a5b4fc`, Space Grotesk headings and Inter body text. Adapt these as reusable, contrast-tested tokens rather than copying layouts or assets. Build accessible, responsive navigation, forms, tables and feedback states with keyboard and reduced-motion support.

## Phases and gates

1. Foundation: reproducible toolchain, migrations, organization creation, authentication, server-side RBAC, tenant boundaries, audit and automated security tests.
2. Vertical slice: request → explicit customer link → engagement → invoice → payment → support ticket, with real persisted UI actions and desktop/mobile browser coverage.
3. Complete the first release: contacts, notes, follow-ups, pipeline, tasks, assignment, support resolution, dashboard, filters and operational states; expand authorization and failure tests.
4. Contract workspace, provider adapters, operational documentation, backups/restore exercises and deployment hardening. AI and external services are optional and explicitly unconfigured until enabled.
5. Consider inventory, HR, procurement and accounting only after their workflows, permissions and tests are designed; no placeholder modules.

Before a release or merge, run reproducible installation, type checking, lint, unit and integration tests, authorization and tenant-isolation tests, browser tests at desktop and mobile sizes, build and dependency audit. Required CI checks must pass. A pull request is not evidence of production readiness.

## Decisions and assumptions

- License: MIT, selected by the owner.
- Contract Clear AI sample README was reviewed; a deeper code and license review is pending.
- A local PostgreSQL installation or container is a proposed prerequisite; no paid account is needed for local development. Hosting, managed database, object storage, email delivery and AI providers are optional deployment choices with separate credentials and costs.
- Backups and restoration must be tested on a separate target, never by resetting or overwriting real data.
