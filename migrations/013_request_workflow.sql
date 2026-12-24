-- Add workflow metadata without changing or converting legacy leads/customers.
CREATE TABLE request_workflow (
 org_id TEXT NOT NULL, request_id TEXT NOT NULL,
 stage TEXT NOT NULL DEFAULT 'new' CHECK(stage IN ('new','reviewing','planned','closed')),
 assignee_id TEXT REFERENCES users(id), customer_id TEXT, engagement_id TEXT,
 revision INTEGER NOT NULL DEFAULT 0 CHECK(revision BETWEEN 0 AND 2147483647),
 PRIMARY KEY(org_id,request_id),
 FOREIGN KEY(org_id,request_id) REFERENCES service_requests(org_id,id),
 FOREIGN KEY(org_id,customer_id) REFERENCES customers(org_id,id),
 FOREIGN KEY(org_id,engagement_id) REFERENCES engagements(org_id,id)
);
INSERT INTO request_workflow(org_id,request_id) SELECT org_id,id FROM service_requests;
