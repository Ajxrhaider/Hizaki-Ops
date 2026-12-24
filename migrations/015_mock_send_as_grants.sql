-- Prototype policy only: no sender or live provider exists.
CREATE TABLE mock_mail_send_as_grants (
 org_id TEXT NOT NULL REFERENCES organizations(id), user_id TEXT NOT NULL REFERENCES users(id),
 mailbox_id TEXT NOT NULL CHECK(mailbox_id IN ('inbox','studio')),
 PRIMARY KEY(org_id,user_id,mailbox_id)
);
