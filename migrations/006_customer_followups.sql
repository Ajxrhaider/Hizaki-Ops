-- Customer notes and follow-ups remain scoped to the same organization.
CREATE TABLE customer_notes (
 id TEXT PRIMARY KEY, org_id TEXT NOT NULL, customer_id TEXT NOT NULL,
 body TEXT NOT NULL CHECK(length(trim(body)) BETWEEN 1 AND 2000),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(org_id,customer_id) REFERENCES customers(org_id,id)
);
CREATE INDEX customer_notes_customer ON customer_notes(org_id,customer_id);
CREATE TABLE customer_followups (
 id TEXT PRIMARY KEY, org_id TEXT NOT NULL, customer_id TEXT NOT NULL,
 title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 160),
 due_date TEXT, status TEXT NOT NULL CHECK(status IN ('open','completed')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(org_id,customer_id) REFERENCES customers(org_id,id)
);
CREATE INDEX customer_followups_customer ON customer_followups(org_id,customer_id,status);
