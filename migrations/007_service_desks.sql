-- Each specialized record is attached to a same-tenant, same-category work order.
CREATE UNIQUE INDEX work_orders_tenant_id_category ON work_orders(org_id,id,category);
CREATE TABLE service_details (
 org_id TEXT NOT NULL, work_order_id TEXT NOT NULL,
 category TEXT NOT NULL CHECK(category IN ('technical','creative')),
 item TEXT NOT NULL CHECK(length(trim(item)) BETWEEN 1 AND 160),
 summary TEXT NOT NULL CHECK(length(trim(summary)) BETWEEN 1 AND 2000),
 stage TEXT NOT NULL,
 version INTEGER NOT NULL CHECK(version >= 1), updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(org_id,work_order_id),
 CHECK((category='technical' AND stage IN ('received','diagnosing','awaiting_approval','in_service','ready','handed_over')) OR
       (category='creative' AND stage IN ('discovery','production','review','approved','delivered'))),
 FOREIGN KEY(org_id,work_order_id,category) REFERENCES work_orders(org_id,id,category)
);
