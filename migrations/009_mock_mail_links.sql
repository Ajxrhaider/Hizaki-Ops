-- Only synthetic fixture IDs may be linked; no messages or credentials are stored here.
CREATE TABLE mock_mail_links (
 org_id TEXT NOT NULL REFERENCES organizations(id), message_id TEXT NOT NULL,
 work_order_id TEXT NOT NULL, PRIMARY KEY(org_id,message_id),
 FOREIGN KEY(org_id,work_order_id) REFERENCES work_orders(org_id,id)
);
