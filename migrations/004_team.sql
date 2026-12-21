-- Preserve the original role column for old SQLite constraints; access_role is authoritative.
ALTER TABLE users ADD COLUMN access_role TEXT NOT NULL DEFAULT 'owner' CHECK(access_role IN ('owner','viewer'));
ALTER TABLE users ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1));
CREATE TABLE team_invites (
 id TEXT PRIMARY KEY, org_id TEXT NOT NULL REFERENCES organizations(id), email TEXT NOT NULL,
 token_hash TEXT NOT NULL UNIQUE, expires_at INTEGER NOT NULL, used_at INTEGER,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX team_invites_org ON team_invites(org_id);
