-- EXPERIMENTAL: local service desk parity, not connected to hosted APIs.
ALTER TABLE hizaki.work_orders ADD CONSTRAINT work_order_category_unique UNIQUE(org_id,id,category);
CREATE TABLE hizaki.service_details (
 org_id uuid NOT NULL, work_order_id uuid NOT NULL,
 category text NOT NULL CHECK(category IN ('technical','creative')),
 item text NOT NULL CHECK(length(trim(item)) BETWEEN 1 AND 160),
 summary text NOT NULL CHECK(length(trim(summary)) BETWEEN 1 AND 2000),
 stage text NOT NULL, version integer NOT NULL CHECK(version >= 1), updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(org_id,work_order_id),
 CHECK((category='technical' AND stage IN ('received','diagnosing','awaiting_approval','in_service','ready','handed_over')) OR
       (category='creative' AND stage IN ('discovery','production','review','approved','delivered'))),
 FOREIGN KEY(org_id,work_order_id,category) REFERENCES hizaki.work_orders(org_id,id,category)
);
ALTER TABLE hizaki.service_details ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE hizaki.service_details FROM PUBLIC;
