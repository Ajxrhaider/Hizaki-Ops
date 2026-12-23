-- EXPERIMENTAL: parity with local customer activity; not connected to the app.
CREATE TABLE hizaki.customer_notes (
 id uuid PRIMARY KEY, org_id uuid NOT NULL, customer_id uuid NOT NULL,
 body text NOT NULL CHECK(length(trim(body)) BETWEEN 1 AND 2000),
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(org_id,customer_id) REFERENCES hizaki.customers(org_id,id)
);
CREATE TABLE hizaki.customer_followups (
 id uuid PRIMARY KEY, org_id uuid NOT NULL, customer_id uuid NOT NULL,
 title text NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 160),
 due_date date, status text NOT NULL CHECK(status IN ('open','completed')),
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(org_id,customer_id) REFERENCES hizaki.customers(org_id,id)
);
CREATE INDEX ON hizaki.customer_notes(org_id,customer_id,created_at DESC);
CREATE INDEX ON hizaki.customer_followups(org_id,customer_id,status,due_date);
ALTER TABLE hizaki.customer_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE hizaki.customer_followups ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE hizaki.customer_notes,hizaki.customer_followups FROM PUBLIC;
