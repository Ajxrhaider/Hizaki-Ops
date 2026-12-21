-- Some development databases reached version 4 before is_active was added.
-- The migration runner checks table_info and adds the column only if absent.
SELECT 1;
