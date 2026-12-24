-- Additive prototype tables; existing leads and customers are untouched.
CREATE TABLE service_requests (
 id TEXT PRIMARY KEY, org_id TEXT NOT NULL REFERENCES organizations(id),
 requester_name TEXT NOT NULL, requester_email TEXT NOT NULL, subject TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(org_id,id)
);
CREATE INDEX service_requests_org ON service_requests(org_id);
-- Grants cover synthetic read access only. Owners retain access; no send capability exists.
CREATE TABLE mock_mail_read_grants (
 org_id TEXT NOT NULL REFERENCES organizations(id), user_id TEXT NOT NULL REFERENCES users(id),
 mailbox_id TEXT NOT NULL CHECK(mailbox_id IN ('inbox','studio')),
 PRIMARY KEY(org_id,user_id,mailbox_id)
);
