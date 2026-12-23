-- EXPERIMENTAL: index for a future hosted follow-up queue; backend is not connected.
CREATE INDEX customer_followups_queue ON hizaki.customer_followups(org_id,status,due_date);
