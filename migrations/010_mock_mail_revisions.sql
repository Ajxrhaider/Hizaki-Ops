-- Keep revision tombstones after unlink so stale edits cannot pass after an ABA change.
CREATE TABLE mock_mail_link_revisions (
 org_id TEXT NOT NULL REFERENCES organizations(id), message_id TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 2147483647),
 PRIMARY KEY(org_id,message_id)
);
INSERT INTO mock_mail_link_revisions(org_id,message_id,revision)
 SELECT org_id,message_id,1 FROM mock_mail_links;
