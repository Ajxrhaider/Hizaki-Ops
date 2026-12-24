# Optional synthetic mail module

Hizaki Ops is primarily the Hizaki Labs CRM/ERP. Mail is an optional module, not a prerequisite for requests, customers or work. Set `HIZAKI_MOCK_MAIL=off` before starting the local API to disable synthetic routes and navigation; default `on` retains existing prototype behavior. This flag does not delete data, change migrations or affect external services. Invalid values fail before opening a database. Tests cover core requests with mail disabled and with a failing synthetic adapter. The switch is local process configuration, not a production feature-management system.

The module remains inside the same process and SQLite schema today; it is **not yet a standalone client or independently deployable service**. The reader interface is injected at composition time and the module owns synthetic link/grant tables. CRM owns requests and work orders. For later separation, replace direct database joins and shared transactions with versioned authenticated CRM APIs or explicit integration ports, tenant-scoped identities, independently authorized links, service-to-service authentication, ownership and retention boundaries, and failure/reconciliation contracts. Never make core transactions depend on provider availability. Do not infer customer identity or access from an email address.

The mock inbox shows fixed plaintext fixtures and lets an owner explicitly link a message to an existing request and/or work order. Each link type has an independent persistent revision; a stale or cross-tenant write is rejected. Links do not create or alter CRM records. Message IDs and mailbox IDs are fixture-specific, not a model suitable for real providers; no external mail has been accessed.

Read grants and **simulated send-as flags** are separate per viewer and synthetic mailbox. Neither implies the other, distribution membership or actual provider permission. Owners manage these flags; viewer linking remains forbidden. No send route or transport exists, and no simulated flag authorizes sending. Deactivation removes both grant types. Real send-as requires independently enforced server authorization, provider capability and owner approval. Distribution, shared inbox and send-as remain distinct requirements.

Migrations 9–17 apply automatically at startup even when the module is off. Stop writers, obtain approval, take a SQLite-aware backup including WAL and verify a restore on a separate path before upgrading any existing database. Restore discards later writes; never run mixed versions against one database. Synthetic tests do not replace a real recovery drill.

## Provider design, not a connection

`src/server/mail/provider.ts` defines preliminary reader/sender interfaces; `mock.ts` supplies only synthetic reads. No real transport implementation or send route exists. AfeesHost is a possible first test provider: the owner reports cPanel lists IMAP over TLS on port 993 and authenticated SMTP over TLS on port 465. Hostname, connectivity, authentication options and certificate validity have not been verified. No settings or routing have been changed; existing Zoho and group mail must remain untouched. Future connectivity requires separate authorization, isolated test accounts, certificate verification, least-privilege credentials and a threat model.

## Next milestones

1. Design request-first intake and permission boundaries, including mailbox grants, without overwriting existing data. Decide manual request/work-item association and retention rules.
2. Expand mock provider contracts for folders, cursors, drafts, failures and capabilities; design explicit authorization, safe rendering, attachment policies and privacy-preserving audit. Verify untrusted HTML cannot execute or load remote resources.
3. Design a durable outbox with explicit unknown-send state and no blind retry; define offline cache, conflict handling and recovery. High-risk writes require visible review, not silent reconciliation.
4. Evaluate Windows/Linux desktop and Android/iOS native packaging, platform secure storage, background sync, notification behavior and group mailbox/distribution semantics. None is implemented or tested here.
5. Only after approval, test a real provider using a dedicated test mailbox, validated TLS, security review and no production DNS/routing changes. Provider-specific group behavior and detailed access controls remain open decisions.

## Request-first design (partially implemented)

The prototype now has tenant-owned requests with requester information, subject and state, and an optional explicit customer link and engagement creation. Intake source and request-to-work-order links remain future work. An owner should make and confirm those links; receiving a message must not automatically create a customer, request or engagement. The existing lead tables and customer records remain intact; do not relabel legacy leads or silently transform them. Further migrations must be exercised against synthetic copies, with record counts and relationship reconciliation and a separately tested recovery plan. Preserve the original backup and explicitly account for any writes made after the backup; rolling back by restoring an old snapshot discards those later writes.

## Backup and recovery boundary

Migrations 9 through 17 run automatically when this version starts against an older SQLite file. Stop the application and take a consistent SQLite backup using SQLite's online backup API or another documented SQLite-aware method that accounts for WAL before running new code. Store it securely and verify integrity and restoration on a separate isolated path; a file copy of only the main database while it is active may omit committed WAL data. Do not overwrite a live database or delete WAL/SHM files. Older application versions reject newer database versions; do not run mixed versions against the same database. The automated v8-to-v10 and v9-to-v10 tests use backups and **synthetic** data on separate temporary files; it is not a tested production recovery procedure. Migration 9 does not change existing leads or customers, and no local database was touched by this development work.

## Remaining risks and group semantics

A distribution list delivers to members; a shared inbox stores a common mailbox and shared workflow; a contact group is just an address-book recipient list. The agreed direction is distribution to every member, an optional shared inbox, and separately granted send-as permission. They must be independently configurable; provider capabilities, exact membership and delegation workflows remain open. No group provisioner is included, and existing live mail, web form notifications and DNS must stay untouched.

Synthetic mailbox read grants are implemented for viewers, but are not evidence of real-provider or per-action security. No durable sessions, production data adapter, native packages, background synchronization, draft/attachment handling, message sending or offline storage is provided. Mock link revisions persist across unlink/relink, but real-mail synchronization still needs a separately designed concurrency model. Provider capabilities, approved authentication, consent and retention are undecided. An ambiguous future send must remain in an explicit unknown state until reconciled, never blindly retried. Security, privacy and accessibility reviews remain necessary.

Packaging is undecided: assess a browser/PWA (limited background and offline behavior), desktop shell versus native Windows/Linux clients, and native or hybrid Android/iOS approaches against platform secure storage, background execution, updates and accessibility. Existing browser viewport tests are not native-device tests.

## Synthetic read permissions

Owners can grant and revoke read access for active viewers independently for the general and studio synthetic mailboxes. Viewer grants do not allow linking or sending; owners have access by role. Deactivation blocks login and revokes grants; future reactivation must not restore them. These are prototype-only permissions, not provider provisioning, shared inbox membership, or send-as authorization. Requests are separate intake records; an owner can explicitly create one engagement after linking an existing customer, and owners can manually link synthetic inbox messages to existing requests.
