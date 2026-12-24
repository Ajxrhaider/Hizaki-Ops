-- Module-owned synthetic links; nullable tombstones retain revisions after unlink.
CREATE TABLE mock_mail_request_links (
 org_id TEXT NOT NULL REFERENCES organizations(id), message_id TEXT NOT NULL,
 request_id TEXT, revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 2147483647),
 PRIMARY KEY(org_id,message_id),
 FOREIGN KEY(org_id,request_id) REFERENCES service_requests(org_id,id)
);
