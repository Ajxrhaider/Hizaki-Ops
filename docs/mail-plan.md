# Simulated mail: milestone and future boundaries

This is a local-only, synthetic, owner-only inbox. It does not connect to a mailbox, receive or send mail, use credentials, sync, cache offline or handle groups. The synthetic messages are plain text, never rendered as HTML, and example links only associate fixed fixtures with existing work orders. Links are organization-scoped, audited and conflict-checked. They do not create customer requests or alter leads. Back up before applying SQLite migrations 9 and 10. The application remains a prototype for synthetic data only.

## Foundations still missing

The system has no request model and its lead-based workflow does not match Hizaki Labs' request-first business. Preserve existing lead records while designing a non-destructive migration. Mailbox-specific permissions, delegated access, secure durable sessions, hosted data and a production security review do not exist. The owner-only guard is an explicit **temporary** policy for this synthetic mailbox, not a reusable real-mailbox ACL. Viewers cannot access its API.

## Provider design, not a connection

`src/server/mail/provider.ts` defines preliminary reader/sender interfaces; `mock.ts` supplies only synthetic reads. No real transport implementation or send route exists. AfeesHost is the planned first test provider: the owner reports cPanel lists IMAP over TLS on port 993 and authenticated SMTP over TLS on port 465. Hostname, connectivity, authentication options and certificate validity have not been verified. No settings or routing have been changed; existing Zoho and group mail must remain untouched. Future connectivity requires separate authorization, isolated test accounts, certificate verification, least-privilege credentials and a threat model.

## Next milestones

1. Design request-first intake and permission boundaries, including mailbox grants, without overwriting existing data. Decide manual request/work-item association and retention rules.
2. Expand mock provider contracts for folders, cursors, drafts, failures and capabilities; design explicit authorization, safe rendering, attachment policies and privacy-preserving audit. Verify untrusted HTML cannot execute or load remote resources.
3. Design a durable outbox with explicit unknown-send state and no blind retry; define offline cache, conflict handling and recovery. High-risk writes require visible review, not silent reconciliation.
4. Evaluate Windows/Linux desktop and Android/iOS native packaging, platform secure storage, background sync, notification behavior and group mailbox/distribution semantics. None is implemented or tested here.
5. Only after approval, test a real provider using a dedicated test mailbox, validated TLS, security review and no production DNS/routing changes. Provider-specific group behavior and detailed access controls remain open decisions.

## Request-first design (partially implemented)

Introduce a tenant-owned client request with an explicit intake source, requester/contact information, summary and state, and optional links to an existing customer or later engagement/work order. An owner should make and confirm those links; receiving a message must not automatically create a customer, request or engagement. The existing lead tables and customer records remain intact. Define the lifecycle and role permissions with the owner before implementation; do not relabel legacy leads or silently transform them. A future additive migration must be exercised against synthetic copies, with record counts and relationship reconciliation and a separately tested recovery plan. Preserve the original backup and explicitly account for any writes made after the backup; rolling back by restoring an old snapshot discards those later writes.

## Backup and recovery boundary

Migrations 9 through 13 run automatically when this version starts against an older SQLite file. Stop the application and take a consistent SQLite backup using SQLite's online backup API or another documented SQLite-aware method that accounts for WAL before running new code. Store it securely and verify integrity and restoration on a separate isolated path; a file copy of only the main database while it is active may omit committed WAL data. Do not overwrite a live database or delete WAL/SHM files. Older application versions reject newer database versions; do not run mixed versions against the same database. The automated v8-to-v10 and v9-to-v10 tests use backups and **synthetic** data on separate temporary files; it is not a tested production recovery procedure. Migration 9 does not change existing leads or customers, and no local database was touched by this development work.

## Remaining risks and group semantics

A distribution list delivers to members; a shared inbox stores a common mailbox and shared workflow; a contact group is just an address-book recipient list. The agreed direction is distribution to every member, an optional shared inbox, and separately granted send-as permission. They must be independently configurable; provider capabilities, exact membership and delegation workflows remain open. No group provisioner is included, and existing live mail, web form notifications and DNS must stay untouched.

Synthetic mailbox read grants are implemented for viewers, but are not evidence of real-provider or per-action security. No durable sessions, production data adapter, native packages, background synchronization, draft/attachment handling, message sending or offline storage is provided. Mock link revisions persist across unlink/relink, but real-mail synchronization still needs a separately designed concurrency model. Provider capabilities, approved authentication, consent and retention are undecided. An ambiguous future send must remain in an explicit unknown state until reconciled, never blindly retried. Security, privacy and accessibility reviews remain necessary.

Packaging is undecided: assess a browser/PWA (limited background and offline behavior), desktop shell versus native Windows/Linux clients, and native or hybrid Android/iOS approaches against platform secure storage, background execution, updates and accessibility. Existing browser viewport tests are not native-device tests.

## Synthetic read permissions

Owners can grant and revoke read access for active viewers independently for the general and studio synthetic mailboxes. Viewer grants do not allow linking or sending; owners have access by role. Deactivation blocks login and revokes grants; future reactivation must not restore them. These are prototype-only permissions, not provider provisioning, shared inbox membership, or send-as authorization. Requests are separate intake records and cannot yet be linked to messages or converted to engagements.
