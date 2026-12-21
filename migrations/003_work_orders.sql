-- Work orders are tenant-bound to existing engagements; no device credentials or files.
CREATE UNIQUE INDEX engagements_tenant_id ON engagements(org_id,id);
CREATE TABLE work_orders (
 id TEXT PRIMARY KEY, org_id TEXT NOT NULL REFERENCES organizations(id), engagement_id TEXT NOT NULL,
 category TEXT NOT NULL CHECK(category IN ('technical','creative','software','games','content','emerging')),
 title TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('queued','in_progress','completed')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(org_id,id),
 FOREIGN KEY(org_id,engagement_id) REFERENCES engagements(org_id,id)
);
CREATE TABLE work_order_tasks (
 id TEXT PRIMARY KEY, org_id TEXT NOT NULL, work_order_id TEXT NOT NULL, title TEXT NOT NULL,
 completed INTEGER NOT NULL DEFAULT 0 CHECK(completed IN (0,1)), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(org_id,work_order_id) REFERENCES work_orders(org_id,id)
);
CREATE INDEX work_orders_tenant_category ON work_orders(org_id,category);
CREATE INDEX work_tasks_tenant_order ON work_order_tasks(org_id,work_order_id);
