-- Keep the organization-wide follow-up queue efficient as records grow.
CREATE INDEX customer_followups_queue ON customer_followups(org_id,status,due_date);
