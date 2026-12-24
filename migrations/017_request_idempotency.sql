-- Requests predating this migration remain unchanged and have no replay key.
CREATE TABLE request_create_operations (
 org_id TEXT NOT NULL REFERENCES organizations(id), request_key TEXT NOT NULL,
 request_id TEXT NOT NULL, payload_hash TEXT NOT NULL,
 PRIMARY KEY(org_id,request_key),
 FOREIGN KEY(org_id,request_id) REFERENCES service_requests(org_id,id)
);
