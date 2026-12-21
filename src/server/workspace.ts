/** Local-only workspace prototype. Not suitable for production deployment. */
import { Router, type Request, type Response, type NextFunction } from 'express';
import session from 'express-session';
import { rateLimit } from 'express-rate-limit';
import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { registerBillingRoutes } from './billing.js';
import { registerWorkOrderRoutes } from './work-orders.js';

declare module 'express-session' { interface SessionData { userId?: string; csrf?: string } }
export type User = { id: string; org_id: string; email: string; role: 'owner'; org_name: string };
const person = z.object({ name: z.string().trim().min(1).max(120), email: z.email().max(254) }).strict();
// Each self-registered account receives its own isolated development workspace.
const defaultOrgName = 'Hizaki Labs';
const signup = z.object({ email: z.email().max(254), password: z.string().min(12).max(72).refine((password) => Buffer.byteLength(password, 'utf8') <= 72) }).strict();
const login = signup.pick({ email: true, password: true });
const item = z.object({ customerId: z.uuid(), title: z.string().trim().min(1).max(160) }).strict();
const text = (value: string) => value.toLowerCase();
const id = () => randomUUID();

/** Open a dedicated SQLite database; never reset data during startup. */
export function openWorkspace(filename: string): Database.Database {
  const db = new Database(filename);
  db.pragma('foreign_keys = ON');
  const version = db.pragma('user_version', { simple: true });
  if (typeof version !== 'number' || version < 0 || version > 3) { db.close(); throw new Error('Unsupported database version'); }
  // Each version is applied atomically; an existing database is never reset.
  const migrations = ['001_workspace.sql', '002_billing.sql', '003_work_orders.sql'];
  for (let i = version; i < migrations.length; i++) {
    const sql = readFileSync(new URL(`../../migrations/${migrations[i]}`, import.meta.url), 'utf8');
    db.transaction(() => { db.exec(sql); db.pragma(`user_version = ${i + 1}`); })();
  }
  return db;
}

export function workspaceRouter(db: Database.Database, secret: string) {
  const router = Router();
  // MemoryStore deliberately limits this prototype to one local process; restarts sign users out.
  router.use(session({ secret, resave: false, saveUninitialized: false, cookie: { httpOnly: true, sameSite: 'lax', secure: false, maxAge: 8 * 60 * 60 * 1000 } }));
  router.use('/auth', rateLimit({ windowMs: 15 * 60_000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false }));
  router.get('/csrf', (req, res) => { req.session.csrf ??= randomBytes(32).toString('hex'); res.json({ csrf: req.session.csrf }); });
  router.use((req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const token = req.get('x-csrf-token'); const expected = req.session.csrf;
    if (!token || !expected || !/^[0-9a-f]{64}$/.test(token) || token.length !== expected.length || !timingSafeEqual(Buffer.from(token), Buffer.from(expected))) return res.status(403).json({ error: 'Session expired. Refresh and try again.' });
    return next();
  });
  const findUser = (req: Request): User | undefined => db.prepare('SELECT users.id, org_id, email, role, organizations.name AS org_name FROM users JOIN organizations ON organizations.id = users.org_id WHERE users.id = ?').get(req.session.userId ?? '') as User | undefined;
  const requireUser = (req: Request, res: Response, next: NextFunction) => { if (!findUser(req)) return res.status(401).json({ error: 'Sign in to continue.' }); return next(); };
  const audit = (user: User, action: string, record: string) => db.prepare('INSERT INTO audit_events(id,org_id,actor_id,action,record_id) VALUES(?,?,?,?,?)').run(id(), user.org_id, user.id, action, record);
  router.post('/auth/signup', async (req, res, next) => {
    const input = signup.safeParse(req.body); if (!input.success) return res.status(400).json({ error: 'Provide a valid email and a password of 12–72 characters (maximum 72 UTF-8 bytes).' });
    try {
      const hash = await bcrypt.hash(input.data.password, 12); const org = id(), user = id(), email = text(input.data.email);
      db.transaction(() => { db.prepare('INSERT INTO organizations VALUES(?,?)').run(org, defaultOrgName); db.prepare('INSERT INTO users VALUES(?,?,?,?,?)').run(user, org, email, hash, 'owner'); audit({ id: user, org_id: org, email, role: 'owner', org_name: defaultOrgName }, 'workspace.created', org); })();
      req.session.regenerate((error) => { if (error) return next(error); req.session.userId = user; req.session.csrf = randomBytes(32).toString('hex'); return res.status(201).json({ csrf: req.session.csrf }); });
    } catch (error) { if (error instanceof Database.SqliteError && error.code === 'SQLITE_CONSTRAINT_UNIQUE') return res.status(409).json({ error: 'Unable to create account with this email.' }); return next(error); }
  });
  router.post('/auth/login', async (req, res, next) => {
    const input = login.safeParse(req.body); if (!input.success) return res.status(400).json({ error: 'Enter your email and password.' });
    const row = db.prepare('SELECT id, password_hash FROM users WHERE email = ?').get(text(input.data.email)) as { id: string; password_hash: string } | undefined;
    // A fixed bcrypt hash keeps nonexistent-user failures on the same expensive path.
    const valid = await bcrypt.compare(input.data.password, row?.password_hash ?? '$2b$12$C6UzMDM.H6dfI/f/IKcEe.4I1pF.wOuZp5r12fSxjAe0iAeQQm3Y6');
    if (!row || !valid) return res.status(401).json({ error: 'Incorrect email or password.' });
    req.session.regenerate((error) => { if (error) return next(error); req.session.userId = row.id; req.session.csrf = randomBytes(32).toString('hex'); return res.json({ csrf: req.session.csrf }); });
  });
  router.post('/auth/logout', requireUser, (req, res, next) => { req.session.destroy((error) => error ? next(error) : res.clearCookie('connect.sid').status(204).end()); });
  router.get('/me', requireUser, (req, res) => { const u = findUser(req)!; res.json({ email: u.email, role: u.role, organization: u.org_name }); });
  router.get('/overview', requireUser, (req, res) => { const u = findUser(req)!; const count = (table: 'leads' | 'customers' | 'engagements' | 'tickets') => (db.prepare(`SELECT count(*) AS count FROM ${table} WHERE org_id = ?`).get(u.org_id) as { count: number }).count; res.json({ leads: count('leads'), customers: count('customers'), engagements: count('engagements'), tickets: count('tickets'), activity: db.prepare('SELECT action,created_at FROM audit_events WHERE org_id = ? ORDER BY rowid DESC LIMIT 10').all(u.org_id) }); });
  router.get('/leads', requireUser, (req, res) => res.json(db.prepare('SELECT id,name,email,status,created_at FROM leads WHERE org_id = ? ORDER BY rowid DESC').all(findUser(req)!.org_id)));
  router.post('/leads', requireUser, (req, res) => { const u = findUser(req)!; const v = person.safeParse(req.body); if (!v.success) return res.status(400).json({ error: 'Enter a name and valid email.' }); const record = id(); db.transaction(() => { db.prepare("INSERT INTO leads(id,org_id,name,email,status) VALUES(?,?,?,?, 'new')").run(record,u.org_id,v.data.name,text(v.data.email)); audit(u,'lead.created',record); })(); return res.status(201).json({ id: record }); });
  router.post('/leads/:id/convert', requireUser, (req, res) => { const u = findUser(req)!; const lead = db.prepare("SELECT name,email FROM leads WHERE id = ? AND org_id = ? AND status = 'new'").get(req.params.id,u.org_id) as { name: string; email: string } | undefined; if (!lead) return res.status(404).json({ error: 'Lead not found or already converted.' }); const record = id(); db.transaction(() => { db.prepare('INSERT INTO customers(id,org_id,name,email) VALUES(?,?,?,?)').run(record,u.org_id,lead.name,lead.email); db.prepare("UPDATE leads SET status='converted' WHERE id=? AND org_id=?").run(req.params.id,u.org_id); audit(u,'lead.converted',record); })(); return res.status(201).json({ id: record }); });
  router.get('/customers', requireUser, (req,res) => res.json(db.prepare('SELECT id,name,email,created_at FROM customers WHERE org_id = ? ORDER BY rowid DESC').all(findUser(req)!.org_id)));
  for (const table of ['engagements','tickets'] as const) {
    const field = table === 'engagements' ? 'title' : 'subject'; const initial = table === 'engagements' ? 'active' : 'open';
    router.get(`/${table}`, requireUser, (req,res) => res.json(db.prepare(`SELECT ${table}.id, ${table}.customer_id, ${table}.${field} AS title, ${table}.status, customers.name AS customer FROM ${table} JOIN customers ON customers.id=${table}.customer_id AND customers.org_id=${table}.org_id WHERE ${table}.org_id=? ORDER BY ${table}.rowid DESC`).all(findUser(req)!.org_id)));
    router.post(`/${table}`, requireUser, (req,res) => { const u = findUser(req)!; const v = item.safeParse(req.body); if (!v.success) return res.status(400).json({ error: 'Choose a customer and provide a title.' }); const customer = db.prepare('SELECT id FROM customers WHERE id=? AND org_id=?').get(v.data.customerId,u.org_id); if (!customer) return res.status(404).json({ error: 'Customer not found.' }); const record = id(); db.transaction(() => { db.prepare(`INSERT INTO ${table}(id,org_id,customer_id,${field},status) VALUES(?,?,?,?,?)`).run(record,u.org_id,v.data.customerId,v.data.title,initial); audit(u,`${table}.created`,record); })(); return res.status(201).json({ id: record }); });
    router.post(`/${table}/:id/complete`, requireUser, (req,res) => { const u = findUser(req)!; const status = table === 'engagements' ? 'completed' : 'resolved'; const changed = db.transaction(() => { const result = db.prepare(`UPDATE ${table} SET status=? WHERE id=? AND org_id=? AND status=?`).run(status,req.params.id,u.org_id,initial); if (result.changes) audit(u,`${table}.${status}`,String(req.params.id)); return result.changes; })(); return changed ? res.status(204).end() : res.status(404).json({ error: 'Record not found or already completed.' }); });
  }
  registerBillingRoutes(router, db, requireUser, findUser, audit);
  registerWorkOrderRoutes(router, db, requireUser, findUser, audit);
  return router;
}
