-- Monetary amounts are integer minor units; composite keys enforce tenant boundaries.
CREATE UNIQUE INDEX engagements_org_id_id ON engagements(org_id, id);
CREATE TABLE invoices (
 id TEXT PRIMARY KEY, org_id TEXT NOT NULL REFERENCES organizations(id), customer_id TEXT NOT NULL,
 engagement_id TEXT NOT NULL, currency TEXT NOT NULL CHECK(currency IN ('NGN','USD','EUR','GBP')),
 tax_basis_points INTEGER NOT NULL CHECK(tax_basis_points BETWEEN 0 AND 10000),
 subtotal_minor INTEGER NOT NULL CHECK(subtotal_minor >= 0), tax_minor INTEGER NOT NULL CHECK(tax_minor >= 0),
 total_minor INTEGER NOT NULL CHECK(total_minor > 0), request_key TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(org_id,id), UNIQUE(org_id,request_key),
 FOREIGN KEY(org_id,customer_id) REFERENCES customers(org_id,id),
 FOREIGN KEY(org_id,engagement_id) REFERENCES engagements(org_id,id)
);
CREATE TABLE invoice_lines (
 id TEXT PRIMARY KEY, org_id TEXT NOT NULL, invoice_id TEXT NOT NULL, description TEXT NOT NULL,
 quantity INTEGER NOT NULL CHECK(quantity > 0), unit_minor INTEGER NOT NULL CHECK(unit_minor >= 0),
 FOREIGN KEY(org_id,invoice_id) REFERENCES invoices(org_id,id)
);
CREATE TABLE payments (
 id TEXT PRIMARY KEY, org_id TEXT NOT NULL, invoice_id TEXT NOT NULL,
 amount_minor INTEGER NOT NULL CHECK(amount_minor > 0), request_key TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(org_id,request_key),
 FOREIGN KEY(org_id,invoice_id) REFERENCES invoices(org_id,id)
);
