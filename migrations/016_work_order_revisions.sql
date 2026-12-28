-- Add independent optimistic versions without rebuilding or deleting existing work.
ALTER TABLE work_orders ADD COLUMN revision INTEGER NOT NULL DEFAULT 0 CHECK(revision BETWEEN 0 AND 2147483647);
ALTER TABLE work_order_tasks ADD COLUMN revision INTEGER NOT NULL DEFAULT 0 CHECK(revision BETWEEN 0 AND 2147483647);
