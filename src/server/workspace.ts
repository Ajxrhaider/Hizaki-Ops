/** Local-only workspace prototype. Not suitable for production deployment. */
import { Router, type Request, type Response, type NextFunction } from 'express';
import session from 'express-session';
import { rateLimit } from 'express-rate-limit';
import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import { randomBytes, randomUUID, timingSafeEqual, createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { registerBillingRoutes } from './billing.js';
import { registerWorkOrderRoutes } from './work-orders.js';
import { registerCustomerActivity } from './customer-activity.js';
import { registerServiceDesks } from './service-desks.js';
import { registerMockMail } from './mail/routes.js';
import type { MailReader } from './mail/provider.js';

declare module 'express-session' { interface SessionData { userId?: string; sessionVersion?: string; csrf?: string } }
export type User = { id: string; org_id: string; email: string; role: 'owner' | 'viewer'; org_name: string };
const person = z.object({ name: z.string().trim().min(1).max(120), email: z.email().max(254) }).strict();
// Each self-registered account receives its own isolated development workspace.
const defaultOrgName = 'Hizaki Labs';
const signup = z.object({ email: z.email().max(254), password: z.string().min(12).max(72).refine((password) => Buffer.byteLength(password, 'utf8') <= 72) }).strict();
const login = signup.pick({ email: true, password: true });
const item = z.object({ customerId: z.uuid(), title: z.string().trim().min(1).max(160) }).strict();
const text = (value: string) => value.toLowerCase();
const id = () => randomUUID();

/** Open a dedicated SQLite database; never reset data during startup. */
export function openWorkspace(filename: string, options: { requireCurrentSchema?: boolean } = {}): Database.Database {
  // Future hosted startup can refuse missing or pending schemas instead of migrating.
  // The local prototype retains automatic migration until its entrypoint is redesigned.
  const db = new Database(filename, { fileMustExist: options.requireCurrentSchema === true });
  try {
    db.pragma('foreign_keys = ON');
    const version = db.pragma('user_version', { simple: true });
    // Each version is applied atomically; an existing database is never reset.
    const migrations = ['001_workspace.sql', '002_billing.sql', '003_work_orders.sql', '004_team.sql', '005_repair_team_active.sql', '006_customer_followups.sql', '007_service_desks.sql', '008_followup_queue.sql', '009_mock_mail_links.sql', '010_mock_mail_revisions.sql', '011_requests_and_mock_mail_access.sql', '012_revoke_inactive_mock_grants.sql', '013_request_workflow.sql', '014_mock_mail_request_links.sql', '015_mock_send_as_grants.sql', '016_work_order_revisions.sql', '017_request_idempotency.sql', '018_session_revocation.sql'];
    if (typeof version !== 'number' || version < 0 || version > migrations.length) throw new Error('Unsupported database version');
    if (options.requireCurrentSchema && version !== migrations.length) throw new Error('Database migration required; startup refused');
    for (let i = version; i < migrations.length; i++) {
      const sql = readFileSync(new URL(`../../migrations/${migrations[i]}`, import.meta.url), 'utf8');
      db.transaction(() => {
        db.exec(sql);
        if (i === 4) {
          // Version 4 briefly existed without this column during local development.
          // Do not rebuild users or drop data; both variants migrate safely.
          const columns = db.pragma('table_info(users)') as { name: string }[];
          if (!columns.some(column => column.name === 'is_active')) db.exec('ALTER TABLE users ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0,1))');
        }
        db.pragma(`user_version = ${i + 1}`);
      })();
    }
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

// Internal integration seam only; callers must independently validate their store,
// TLS termination, proxy boundary, secret and hosted bootstrap before use.
export type WorkspaceSessionConfig = { store: session.Store; secureCookie: true };
export function workspaceRouter(db: Database.Database, secret: string, mail: MailReader | null, options: { allowOwnerSignup?: boolean; sessionConfig?: WorkspaceSessionConfig } = {}) {
  const router = Router();
  // The local entrypoint still uses MemoryStore and non-Secure cookies. An injected
  // store is not evidence of durability; the hosting runtime must verify it.
  router.use(session({ secret, store: options.sessionConfig?.store, resave: false, saveUninitialized: false, cookie: { httpOnly: true, sameSite: 'lax', secure: options.sessionConfig?.secureCookie ?? false, maxAge: 8 * 60 * 60 * 1000 } }));
  router.use('/auth', rateLimit({ windowMs: 15 * 60_000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false }));
  router.get('/csrf', (req, res) => { req.session.csrf ??= randomBytes(32).toString('hex'); res.json({ csrf: req.session.csrf }); });
  router.use((req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    const token = req.get('x-csrf-token'); const expected = req.session.csrf;
    if (!token || !expected || !/^[0-9a-f]{64}$/.test(token) || token.length !== expected.length || !timingSafeEqual(Buffer.from(token), Buffer.from(expected))) return res.status(403).json({ error: 'Session expired. Refresh and try again.' });
    return next();
  });
  const findUser = (req: Request): User | undefined => db.prepare('SELECT users.id, org_id, email, access_role AS role, organizations.name AS org_name FROM users JOIN organizations ON organizations.id = users.org_id WHERE users.id = ? AND users.is_active = 1 AND users.session_version = ?').get(req.session.userId ?? '', req.session.sessionVersion ?? '') as User | undefined;
  const requireUser = (req: Request, res: Response, next: NextFunction) => { if (!findUser(req)) return res.status(401).json({ error: 'Sign in to continue.' }); return next(); };
  const audit = (user: User, action: string, record: string) => db.prepare('INSERT INTO audit_events(id,org_id,actor_id,action,record_id) VALUES(?,?,?,?,?)').run(id(), user.org_id, user.id, action, record);
  router.post('/auth/signup', async (req, res, next) => {
    // Future restricted runtimes must disable public bootstrap and provision separately.
    if (options.allowOwnerSignup === false) return res.status(403).json({ error: 'Workspace setup is disabled.' });
    const input = signup.safeParse(req.body); if (!input.success) return res.status(400).json({ error: 'Provide a valid email and a password of 12–72 characters (maximum 72 UTF-8 bytes).' });
    try {
      const hash = await bcrypt.hash(input.data.password, 12); const org = id(), user = id(), email = text(input.data.email);
      const created = db.transaction(() => { if (db.prepare('SELECT id FROM organizations LIMIT 1').get()) return false; db.prepare('INSERT INTO organizations VALUES(?,?)').run(org, defaultOrgName); db.prepare('INSERT INTO users(id,org_id,email,password_hash,role) VALUES(?,?,?,?,?)').run(user, org, email, hash, 'owner'); audit({ id: user, org_id: org, email, role: 'owner', org_name: defaultOrgName }, 'workspace.created', org); return true; })();
      if (!created) return res.status(409).json({ error: 'Workspace already exists. Sign in or accept an invitation.' });
      req.session.regenerate((error) => { if (error) return next(error); req.session.userId = user; req.session.sessionVersion = 'initial'; req.session.csrf = randomBytes(32).toString('hex'); return res.status(201).json({ csrf: req.session.csrf }); });
    } catch (error) { if (error instanceof Database.SqliteError && error.code === 'SQLITE_CONSTRAINT_UNIQUE') return res.status(409).json({ error: 'Unable to create account with this email.' }); return next(error); }
  });
  // Invitations are bearer secrets: store only their digest and redeem atomically.
  router.post('/auth/accept-invite', async (req,res,next) => {
    const schema=signup.extend({ token:z.string().regex(/^[a-f0-9]{64}$/) }).strict();
    const v=schema.safeParse(req.body); if(!v.success)return res.status(400).json({error:'Check the invitation, email and password.'});
    try {
      const hash=await bcrypt.hash(v.data.password,12), digest=createHash('sha256').update(v.data.token).digest('hex'), email=text(v.data.email), user=id();
      const accepted=db.transaction(()=>{
        const invite=db.prepare('SELECT id,org_id FROM team_invites WHERE token_hash=? AND email=? AND used_at IS NULL AND expires_at>?').get(digest,email,Date.now()) as {id:string;org_id:string}|undefined;
        if(!invite || db.prepare('SELECT id FROM users WHERE email=?').get(email))return false;
        db.prepare("INSERT INTO users(id,org_id,email,password_hash,role,access_role) VALUES(?,?,?,?,'owner','viewer')").run(user,invite.org_id,email,hash);
        db.prepare('UPDATE team_invites SET used_at=? WHERE id=?').run(Date.now(),invite.id);
        audit({id:user,org_id:invite.org_id,email,role:'viewer',org_name:''},'team.invitation_accepted',user); return true;
      })();
      if(!accepted)return res.status(400).json({error:'Invitation is invalid, expired, already used, or email is unavailable.'});
      req.session.regenerate(error=>{if(error)return next(error);req.session.userId=user;req.session.sessionVersion='initial';req.session.csrf=randomBytes(32).toString('hex');return res.status(201).json({csrf:req.session.csrf});});
    } catch(error){return next(error);}
  });
  router.post('/auth/login', async (req, res, next) => {
    const input = login.safeParse(req.body); if (!input.success) return res.status(400).json({ error: 'Enter your email and password.' });
    const row = db.prepare('SELECT id, password_hash, session_version FROM users WHERE email = ? AND is_active = 1').get(text(input.data.email)) as { id: string; password_hash: string; session_version: string } | undefined;
    // A fixed bcrypt hash keeps nonexistent-user failures on the same expensive path.
    const valid = await bcrypt.compare(input.data.password, row?.password_hash ?? '$2b$12$C6UzMDM.H6dfI/f/IKcEe.4I1pF.wOuZp5r12fSxjAe0iAeQQm3Y6');
    if (!row || !valid) return res.status(401).json({ error: 'Incorrect email or password.' });
    req.session.regenerate((error) => { if (error) return next(error); req.session.userId = row.id; req.session.sessionVersion = row.session_version; req.session.csrf = randomBytes(32).toString('hex'); return res.json({ csrf: req.session.csrf }); });
  });
  router.post('/auth/logout', requireUser, (req, res, next) => { req.session.destroy((error) => error ? next(error) : res.clearCookie('connect.sid', { httpOnly: true, sameSite: 'lax', secure: options.sessionConfig?.secureCookie ?? false }).status(204).end()); });
  // A viewer can inspect operational and billing data but cannot modify it.
  // This server-side guard covers all current and future workspace mutations.
  router.use((req,res,next)=>{if(['GET','HEAD','OPTIONS'].includes(req.method))return next();const u=findUser(req);if(u?.role==='viewer')return res.status(403).json({error:'Your role is read-only.'});return next();});
  const requireOwner=(req:Request,res:Response,next:NextFunction)=>{const u=findUser(req);if(!u)return res.status(401).json({error:'Sign in to continue.'});if(u.role!=='owner')return res.status(403).json({error:'Owner access required.'});return next();};
  const requestInput = z.object({ requesterName:z.string().trim().min(1).max(120), requesterEmail:z.email().max(254), subject:z.string().trim().min(1).max(160), requestKey:z.uuid() }).strict();
  router.get('/requests',requireUser,(req,res)=>res.json(db.prepare('SELECT r.id,r.requester_name,r.requester_email,r.subject,w.stage AS status,w.assignee_id,w.customer_id,w.engagement_id,w.revision,r.created_at FROM service_requests r JOIN request_workflow w ON w.org_id=r.org_id AND w.request_id=r.id WHERE r.org_id=? ORDER BY r.rowid DESC').all(findUser(req)!.org_id)));
  router.post('/requests',requireUser,(req,res)=>{
    const u=findUser(req)!, v=requestInput.safeParse(req.body); if(!v.success)return res.status(400).json({error:'Enter a requester name, valid email and subject.'});
    const input=v.data, email=text(input.requesterEmail);
    // Retain only a digest for comparing a replay even if the request subject is later edited.
    const digest=createHash('sha256').update(JSON.stringify([input.requesterName,email,input.subject])).digest('hex');
    const outcome=db.transaction(()=>{
      const prior=db.prepare('SELECT request_id,payload_hash FROM request_create_operations WHERE org_id=? AND request_key=?').get(u.org_id,input.requestKey) as {request_id:string;payload_hash:string}|undefined;
      if(prior)return {status:prior.payload_hash===digest?200:409,id:prior.request_id};
      const record=id();db.prepare('INSERT INTO service_requests(id,org_id,requester_name,requester_email,subject) VALUES(?,?,?,?,?)').run(record,u.org_id,input.requesterName,email,input.subject);
      db.prepare('INSERT INTO request_workflow(org_id,request_id) VALUES(?,?)').run(u.org_id,record);
      db.prepare('INSERT INTO request_create_operations(org_id,request_key,request_id,payload_hash) VALUES(?,?,?,?)').run(u.org_id,input.requestKey,record,digest);
      audit(u,'request.created',record);return {status:201,id:record};
    }).immediate();
    if(outcome.status===409)return res.status(409).json({error:'Request key was already used for different details.'});
    return res.status(outcome.status).json({id:outcome.id});
  });
  router.get('/request-options',requireUser,(req,res)=>{const u=findUser(req)!;return res.json({customers:db.prepare('SELECT id,name FROM customers WHERE org_id=? ORDER BY name').all(u.org_id),assignees:db.prepare('SELECT id,email FROM users WHERE org_id=? AND is_active=1 ORDER BY email').all(u.org_id)});});
  const requestUpdate=z.object({subject:z.string().trim().min(1).max(160),stage:z.enum(['new','reviewing','planned','closed']),assigneeId:z.uuid().nullable(),customerId:z.uuid().nullable(),expectedRevision:z.number().int().min(0).max(2147483646)}).strict();
  router.post('/requests/:id/update',requireOwner,(req,res)=>{
    const u=findUser(req)!,v=requestUpdate.safeParse(req.body);if(!v.success)return res.status(400).json({error:'Check request details and revision.'});const d=v.data;
    const result=db.transaction(()=>{
      const current=db.prepare('SELECT customer_id,engagement_id,revision FROM request_workflow WHERE org_id=? AND request_id=?').get(u.org_id,req.params.id) as {customer_id:string|null;engagement_id:string|null;revision:number}|undefined;
      if(!current)return 'missing';if(current.revision!==d.expectedRevision)return 'conflict';
      if(d.customerId&&!db.prepare('SELECT 1 FROM customers WHERE org_id=? AND id=?').get(u.org_id,d.customerId))return 'missing';
      if(d.assigneeId&&!db.prepare('SELECT 1 FROM users WHERE org_id=? AND id=? AND is_active=1').get(u.org_id,d.assigneeId))return 'missing';
      if(current.engagement_id&&current.customer_id!==d.customerId)return 'linked';
      db.prepare('UPDATE service_requests SET subject=? WHERE org_id=? AND id=?').run(d.subject,u.org_id,req.params.id);
      db.prepare('UPDATE request_workflow SET stage=?,assignee_id=?,customer_id=?,revision=revision+1 WHERE org_id=? AND request_id=?').run(d.stage,d.assigneeId,d.customerId,u.org_id,req.params.id);
      audit(u,'request.updated',String(req.params.id));return 'saved';
    }).immediate();
    if(result==='missing')return res.status(404).json({error:'Request, customer or active assignee not found.'});
    if(result==='conflict')return res.status(409).json({error:'Request changed. Refresh before updating.'});
    if(result==='linked')return res.status(409).json({error:'Customer cannot change after engagement creation.'});return res.status(204).end();
  });
  router.post('/requests/:id/engagement',requireOwner,(req,res)=>{
    const u=findUser(req)!,v=z.object({title:z.string().trim().min(1).max(160),expectedRevision:z.number().int().min(0).max(2147483646)}).strict().safeParse(req.body);
    if(!v.success)return res.status(400).json({error:'Provide an engagement title and revision.'});
    const result=db.transaction(()=>{
      const current=db.prepare('SELECT customer_id,engagement_id,revision FROM request_workflow WHERE org_id=? AND request_id=?').get(u.org_id,req.params.id) as {customer_id:string|null;engagement_id:string|null;revision:number}|undefined;
      if(!current)return 'missing';if(current.revision!==v.data.expectedRevision)return 'conflict';if(!current.customer_id||current.engagement_id)return 'invalid';
      const engagement=id();db.prepare("INSERT INTO engagements(id,org_id,customer_id,title,status) VALUES(?,?,?,?,'active')").run(engagement,u.org_id,current.customer_id,v.data.title);
      db.prepare('UPDATE request_workflow SET engagement_id=?,stage=?,revision=revision+1 WHERE org_id=? AND request_id=?').run(engagement,'planned',u.org_id,req.params.id);
      audit(u,'engagements.created',engagement);audit(u,'request.engagement_created',String(req.params.id));return engagement;
    }).immediate();
    if(result==='missing')return res.status(404).json({error:'Request not found.'});if(result==='conflict')return res.status(409).json({error:'Request changed. Refresh before continuing.'});if(result==='invalid')return res.status(409).json({error:'Link a customer and ensure an engagement is not already present.'});return res.status(201).json({id:result});
  });
  if(mail) registerMockMail(router, db, requireOwner, findUser, audit, mail);
  router.get('/team',requireOwner,(req,res)=>{const u=findUser(req)!;return res.json({users:db.prepare('SELECT id,email,access_role AS role,is_active FROM users WHERE org_id=? ORDER BY email').all(u.org_id),invites:db.prepare('SELECT id,email,expires_at,used_at FROM team_invites WHERE org_id=? ORDER BY rowid DESC').all(u.org_id)});});
  // Deactivation is checked on every request, invalidating existing viewer sessions.
  router.post('/team/members/:id/deactivate',requireOwner,(req,res)=>{const u=findUser(req)!;const changed=db.transaction(()=>{const r=db.prepare("UPDATE users SET is_active=0,session_version=? WHERE org_id=? AND id=? AND access_role='viewer' AND is_active=1").run(randomUUID(),u.org_id,req.params.id);if(r.changes){const grants=db.prepare('SELECT mailbox_id FROM mock_mail_read_grants WHERE org_id=? AND user_id=?').all(u.org_id,req.params.id) as {mailbox_id:string}[]; db.prepare('DELETE FROM mock_mail_read_grants WHERE org_id=? AND user_id=?').run(u.org_id,req.params.id); for(const grant of grants)audit(u,'mock_mail.read_revoked',`${grant.mailbox_id}:${String(req.params.id)}`); const sendGrants=db.prepare('SELECT mailbox_id FROM mock_mail_send_as_grants WHERE org_id=? AND user_id=?').all(u.org_id,req.params.id) as {mailbox_id:string}[]; db.prepare('DELETE FROM mock_mail_send_as_grants WHERE org_id=? AND user_id=?').run(u.org_id,req.params.id); for(const grant of sendGrants)audit(u,'mock_mail.send_as_revoked',`${grant.mailbox_id}:${String(req.params.id)}`); audit(u,'team.member_deactivated',String(req.params.id));}return r.changes;})();return changed?res.status(204).end():res.status(404).json({error:'Active viewer not found.'});});
  router.post('/team/invites',requireOwner,(req,res)=>{
    const u=findUser(req)!;const v=z.object({email:z.email().max(254)}).strict().safeParse(req.body);
    if(!v.success)return res.status(400).json({error:'Enter a valid email.'});
    const email=text(v.data.email), now=Date.now(), token=randomBytes(32).toString('hex'), invite=id(), expires=now+24*60*60*1000;
    // Reserve the write lock before checking, so concurrent issuers cannot create
    // two active invitations for the same address within one workspace.
    const outcome=db.transaction(()=>{
      if(db.prepare('SELECT id FROM users WHERE email=?').get(email))return 'account';
      if(db.prepare('SELECT id FROM team_invites WHERE org_id=? AND email=? AND used_at IS NULL AND expires_at>?').get(u.org_id,email,now))return 'pending';
      db.prepare('INSERT INTO team_invites(id,org_id,email,token_hash,expires_at) VALUES(?,?,?,?,?)').run(invite,u.org_id,email,createHash('sha256').update(token).digest('hex'),expires);
      audit(u,'team.invitation_created',invite);return 'created';
    }).immediate();
    if(outcome==='account')return res.status(409).json({error:'Account already exists.'});
    if(outcome==='pending')return res.status(409).json({error:'An active invitation already exists. Revoke it before creating another.'});
    return res.status(201).json({token,expiresAt:expires});
  });
  router.post('/team/invites/:id/revoke',requireOwner,(req,res)=>{const u=findUser(req)!;const changed=db.transaction(()=>{const r=db.prepare('UPDATE team_invites SET used_at=? WHERE org_id=? AND id=? AND used_at IS NULL').run(Date.now(),u.org_id,req.params.id);if(r.changes)audit(u,'team.invitation_revoked',String(req.params.id));return r.changes;})();return changed?res.status(204).end():res.status(404).json({error:'Invitation not found or no longer active.'});});
  router.get('/me', requireUser, (req, res) => { const u = findUser(req)!; res.json({ email: u.email, role: u.role, organization: u.org_name, mockMailEnabled: mail !== null }); });
  router.get('/overview', requireUser, (req, res) => { const u = findUser(req)!; const count = (table: 'leads' | 'customers' | 'engagements' | 'tickets') => (db.prepare(`SELECT count(*) AS count FROM ${table} WHERE org_id = ?`).get(u.org_id) as { count: number }).count; res.json({ leads: count('leads'), customers: count('customers'), engagements: count('engagements'), tickets: count('tickets'), followups: (db.prepare("SELECT count(*) AS count FROM customer_followups WHERE org_id=? AND status='open'").get(u.org_id) as {count:number}).count, activity: db.prepare('SELECT action,created_at FROM audit_events WHERE org_id = ? ORDER BY rowid DESC LIMIT 10').all(u.org_id) }); });
  router.get('/leads', requireUser, (req, res) => res.json(db.prepare('SELECT id,name,email,status,created_at FROM leads WHERE org_id = ? ORDER BY rowid DESC').all(findUser(req)!.org_id)));
  router.post('/leads', requireUser, (req, res) => { const u = findUser(req)!; const v = person.safeParse(req.body); if (!v.success) return res.status(400).json({ error: 'Enter a name and valid email.' }); const record = id(); db.transaction(() => { db.prepare("INSERT INTO leads(id,org_id,name,email,status) VALUES(?,?,?,?, 'new')").run(record,u.org_id,v.data.name,text(v.data.email)); audit(u,'lead.created',record); })(); return res.status(201).json({ id: record }); });
  router.post('/leads/:id/convert', requireUser, (req, res) => {
    const u=findUser(req)!;
    // Lock before reading: concurrent processes must not both convert the same lead.
    const record=db.transaction(()=>{
      const lead=db.prepare("SELECT name,email FROM leads WHERE id=? AND org_id=? AND status='new'").get(req.params.id,u.org_id) as {name:string;email:string}|undefined;
      if(!lead)return null;
      const customer=id();db.prepare('INSERT INTO customers(id,org_id,name,email) VALUES(?,?,?,?)').run(customer,u.org_id,lead.name,lead.email);
      db.prepare("UPDATE leads SET status='converted' WHERE id=? AND org_id=? AND status='new'").run(req.params.id,u.org_id);
      audit(u,'lead.converted',customer);return customer;
    }).immediate();
    return record?res.status(201).json({id:record}):res.status(404).json({error:'Lead not found or already converted.'});
  });
  router.get('/customers', requireUser, (req,res) => res.json(db.prepare('SELECT id,name,email,created_at FROM customers WHERE org_id = ? ORDER BY rowid DESC').all(findUser(req)!.org_id)));
  for (const table of ['engagements','tickets'] as const) {
    const field = table === 'engagements' ? 'title' : 'subject'; const initial = table === 'engagements' ? 'active' : 'open';
    router.get(`/${table}`, requireUser, (req,res) => res.json(db.prepare(`SELECT ${table}.id, ${table}.customer_id, ${table}.${field} AS title, ${table}.status, customers.name AS customer FROM ${table} JOIN customers ON customers.id=${table}.customer_id AND customers.org_id=${table}.org_id WHERE ${table}.org_id=? ORDER BY ${table}.rowid DESC`).all(findUser(req)!.org_id)));
    router.post(`/${table}`, requireUser, (req,res) => { const u = findUser(req)!; const v = item.safeParse(req.body); if (!v.success) return res.status(400).json({ error: 'Choose a customer and provide a title.' }); const customer = db.prepare('SELECT id FROM customers WHERE id=? AND org_id=?').get(v.data.customerId,u.org_id); if (!customer) return res.status(404).json({ error: 'Customer not found.' }); const record = id(); db.transaction(() => { db.prepare(`INSERT INTO ${table}(id,org_id,customer_id,${field},status) VALUES(?,?,?,?,?)`).run(record,u.org_id,v.data.customerId,v.data.title,initial); audit(u,`${table}.created`,record); })(); return res.status(201).json({ id: record }); });
    router.post(`/${table}/:id/complete`, requireUser, (req,res) => { const u = findUser(req)!; const status = table === 'engagements' ? 'completed' : 'resolved'; const changed = db.transaction(() => { const result = db.prepare(`UPDATE ${table} SET status=? WHERE id=? AND org_id=? AND status=?`).run(status,req.params.id,u.org_id,initial); if (result.changes) audit(u,`${table}.${status}`,String(req.params.id)); return result.changes; })(); return changed ? res.status(204).end() : res.status(404).json({ error: 'Record not found or already completed.' }); });
  }
  registerCustomerActivity(router, db, requireUser, findUser, audit);
  registerServiceDesks(router, db, requireUser, findUser, audit);
  registerBillingRoutes(router, db, requireUser, findUser, audit);
  registerWorkOrderRoutes(router, db, requireUser, findUser, audit);
  return router;
}
