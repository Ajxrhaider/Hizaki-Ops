-- EXPERIMENTAL: isolated PostgreSQL foundation; not wired to the running app.
-- Apply only to a dedicated test database after review. No production migration
-- or SQLite import is provided. This intentionally fails if schema already exists.
CREATE SCHEMA hizaki;
REVOKE ALL ON SCHEMA hizaki FROM PUBLIC;

CREATE TABLE hizaki.organizations (
  id uuid PRIMARY KEY, name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120)
);
CREATE TABLE hizaki.users (
  id uuid PRIMARY KEY, org_id uuid NOT NULL REFERENCES hizaki.organizations(id),
  email text NOT NULL UNIQUE, password_hash text NOT NULL,
  access_role text NOT NULL CHECK (access_role IN ('owner','viewer')),
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (org_id, id)
);
CREATE TABLE hizaki.leads (
  id uuid PRIMARY KEY, org_id uuid NOT NULL REFERENCES hizaki.organizations(id),
  name text NOT NULL, email text NOT NULL, status text NOT NULL CHECK (status IN ('new','converted')),
  created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (org_id,id)
);
CREATE TABLE hizaki.customers (
  id uuid PRIMARY KEY, org_id uuid NOT NULL REFERENCES hizaki.organizations(id),
  name text NOT NULL, email text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (org_id,id)
);
CREATE TABLE hizaki.engagements (
  id uuid PRIMARY KEY, org_id uuid NOT NULL REFERENCES hizaki.organizations(id), customer_id uuid NOT NULL,
  title text NOT NULL, status text NOT NULL CHECK (status IN ('active','completed')),
  created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (org_id,id), UNIQUE (org_id,id,customer_id),
  FOREIGN KEY (org_id,customer_id) REFERENCES hizaki.customers(org_id,id)
);
CREATE TABLE hizaki.tickets (
  id uuid PRIMARY KEY, org_id uuid NOT NULL REFERENCES hizaki.organizations(id), customer_id uuid NOT NULL,
  subject text NOT NULL, status text NOT NULL CHECK (status IN ('open','resolved')),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (org_id,customer_id) REFERENCES hizaki.customers(org_id,id)
);
CREATE TABLE hizaki.audit_events (
  id uuid PRIMARY KEY, org_id uuid NOT NULL REFERENCES hizaki.organizations(id), actor_id uuid NOT NULL,
  action text NOT NULL, record_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (org_id,actor_id) REFERENCES hizaki.users(org_id,id)
);
CREATE TABLE hizaki.invoices (
  id uuid PRIMARY KEY, org_id uuid NOT NULL REFERENCES hizaki.organizations(id), customer_id uuid NOT NULL, engagement_id uuid NOT NULL,
  currency text NOT NULL CHECK(currency IN ('NGN','USD','EUR','GBP')),
  tax_basis_points integer NOT NULL CHECK (tax_basis_points BETWEEN 0 AND 10000),
  subtotal_minor bigint NOT NULL CHECK (subtotal_minor BETWEEN 0 AND 999999999999),
  tax_minor bigint NOT NULL CHECK (tax_minor BETWEEN 0 AND 999999999999),
  total_minor bigint NOT NULL CHECK (total_minor BETWEEN 1 AND 999999999999 AND total_minor = subtotal_minor + tax_minor),
  request_key uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(org_id,id), UNIQUE(org_id,request_key),
  FOREIGN KEY(org_id,customer_id) REFERENCES hizaki.customers(org_id,id),
  FOREIGN KEY(org_id,engagement_id,customer_id) REFERENCES hizaki.engagements(org_id,id,customer_id)
);
CREATE TABLE hizaki.invoice_lines (
  id uuid PRIMARY KEY, org_id uuid NOT NULL, invoice_id uuid NOT NULL,
  description text NOT NULL CHECK (length(trim(description)) BETWEEN 1 AND 200),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 1000000), unit_minor bigint NOT NULL CHECK (unit_minor BETWEEN 0 AND 999999999999),
  FOREIGN KEY(org_id,invoice_id) REFERENCES hizaki.invoices(org_id,id)
);
CREATE TABLE hizaki.payments (
  id uuid PRIMARY KEY, org_id uuid NOT NULL, invoice_id uuid NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor BETWEEN 1 AND 999999999999),
  request_key uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(org_id,request_key),
  FOREIGN KEY(org_id,invoice_id) REFERENCES hizaki.invoices(org_id,id)
);
CREATE TABLE hizaki.work_orders (
  id uuid PRIMARY KEY, org_id uuid NOT NULL REFERENCES hizaki.organizations(id), engagement_id uuid NOT NULL,
  category text NOT NULL CHECK(category IN ('technical','creative','software','games','content','emerging')),
  title text NOT NULL, status text NOT NULL CHECK(status IN ('queued','in_progress','completed')),
  created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(org_id,id),
  FOREIGN KEY(org_id,engagement_id) REFERENCES hizaki.engagements(org_id,id)
);
CREATE TABLE hizaki.work_order_tasks (
  id uuid PRIMARY KEY, org_id uuid NOT NULL, work_order_id uuid NOT NULL, title text NOT NULL,
  completed boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(org_id,work_order_id) REFERENCES hizaki.work_orders(org_id,id)
);
CREATE TABLE hizaki.team_invites (
  id uuid PRIMARY KEY, org_id uuid NOT NULL REFERENCES hizaki.organizations(id), email text NOT NULL,
  token_hash text NOT NULL UNIQUE, expires_at timestamptz NOT NULL, used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON hizaki.leads(org_id,created_at DESC);
CREATE INDEX ON hizaki.customers(org_id,created_at DESC);
CREATE INDEX ON hizaki.engagements(org_id,created_at DESC);
CREATE INDEX ON hizaki.tickets(org_id,created_at DESC);
CREATE INDEX ON hizaki.audit_events(org_id,created_at DESC);
CREATE INDEX ON hizaki.invoices(org_id,created_at DESC);
CREATE INDEX ON hizaki.invoice_lines(org_id,invoice_id);
CREATE INDEX ON hizaki.payments(org_id,invoice_id);
CREATE INDEX ON hizaki.work_orders(org_id,category);
CREATE INDEX ON hizaki.work_order_tasks(org_id,work_order_id);
CREATE INDEX ON hizaki.team_invites(org_id);

-- Deny direct client access by default. A future backend must use a narrowly
-- provisioned server role and enforce authorization; no client policies exist.
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'hizaki' LOOP
    EXECUTE format('ALTER TABLE hizaki.%I ENABLE ROW LEVEL SECURITY', r.tablename);
    EXECUTE format('REVOKE ALL ON TABLE hizaki.%I FROM PUBLIC', r.tablename);
  END LOOP;
END $$;
