/** Local customer activity. Every lookup and mutation is scoped to the signed-in organization. */
import { randomUUID } from 'node:crypto';
import type { Request, RequestHandler, Router } from 'express';
import type Database from 'better-sqlite3';
import { z } from 'zod';
import type { User } from './workspace.js';

const noteInput = z.object({ body: z.string().trim().min(1).max(2000) }).strict();
// A date is a calendar date, not a UTC timestamp or an automatic reminder.
const followupInput = z.object({ title: z.string().trim().min(1).max(160), dueDate: z.iso.date().nullable() }).strict();
export function registerCustomerActivity(router: Router, db: Database.Database, requireUser: RequestHandler, findUser: (req: Request) => User | undefined, audit: (user: User, action: string, id: string) => void) {
  const exists = (org: string, id: string) => !!db.prepare('SELECT id FROM customers WHERE org_id=? AND id=?').get(org, id);
  // No date is interpreted by the server: the interface labels overdue using the viewer's local calendar.
  router.get('/followups', requireUser, (req,res) => {
    const u=findUser(req)!;
    return res.json(db.prepare(`SELECT f.id,f.customer_id,c.name AS customer,f.title,f.due_date,f.status,f.created_at
      FROM customer_followups f JOIN customers c ON c.org_id=f.org_id AND c.id=f.customer_id
      WHERE f.org_id=? ORDER BY CASE f.status WHEN 'open' THEN 0 ELSE 1 END,
      CASE WHEN f.due_date IS NULL THEN 1 ELSE 0 END, f.due_date, f.rowid DESC`).all(u.org_id));
  });
  router.get('/customers/:id/activity', requireUser, (req, res) => {
    const u=findUser(req)!, customer=String(req.params.id);
    if (!exists(u.org_id,customer)) return res.status(404).json({error:'Customer not found.'});
    return res.json({
      notes: db.prepare('SELECT id,body,created_at FROM customer_notes WHERE org_id=? AND customer_id=? ORDER BY rowid DESC').all(u.org_id,customer),
      followups: db.prepare("SELECT id,title,due_date,status,created_at FROM customer_followups WHERE org_id=? AND customer_id=? ORDER BY CASE status WHEN 'open' THEN 0 ELSE 1 END, CASE WHEN due_date IS NULL THEN 1 ELSE 0 END, due_date, rowid DESC").all(u.org_id,customer),
    });
  });
  router.post('/customers/:id/notes', requireUser, (req, res) => {
    const u=findUser(req)!, customer=String(req.params.id), parsed=noteInput.safeParse(req.body);
    if(!parsed.success)return res.status(400).json({error:'Enter a note of 1–2000 characters.'});
    if(!exists(u.org_id,customer))return res.status(404).json({error:'Customer not found.'});
    const id=randomUUID(); db.transaction(()=>{db.prepare('INSERT INTO customer_notes(id,org_id,customer_id,body) VALUES(?,?,?,?)').run(id,u.org_id,customer,parsed.data.body);audit(u,'customer_note.created',id);})();
    return res.status(201).json({id});
  });
  router.post('/customers/:id/followups', requireUser, (req, res) => {
    const u=findUser(req)!, customer=String(req.params.id), parsed=followupInput.safeParse(req.body);
    if(!parsed.success)return res.status(400).json({error:'Enter a title and a valid date, or leave the date empty.'});
    if(!exists(u.org_id,customer))return res.status(404).json({error:'Customer not found.'});
    const id=randomUUID(); db.transaction(()=>{db.prepare("INSERT INTO customer_followups(id,org_id,customer_id,title,due_date,status) VALUES(?,?,?,?,?,'open')").run(id,u.org_id,customer,parsed.data.title,parsed.data.dueDate);audit(u,'customer_followup.created',id);})();
    return res.status(201).json({id});
  });
  // Reopening is conditional on the current status, so a stale request cannot silently change an open item.
  router.post('/customers/:id/followups/:followupId/reopen', requireUser, (req,res) => {
    const u=findUser(req)!;
    const changed=db.transaction(()=>{const result=db.prepare("UPDATE customer_followups SET status='open' WHERE org_id=? AND customer_id=? AND id=? AND status='completed'").run(u.org_id,req.params.id,req.params.followupId);if(result.changes)audit(u,'customer_followup.reopened',String(req.params.followupId));return result.changes;})();
    return changed ? res.status(204).end() : res.status(404).json({error:'Completed follow-up not found.'});
  });
  router.post('/customers/:id/followups/:followupId/complete', requireUser, (req,res) => {
    const u=findUser(req)!;
    const changed=db.transaction(()=>{const result=db.prepare("UPDATE customer_followups SET status='completed' WHERE org_id=? AND customer_id=? AND id=? AND status='open'").run(u.org_id,req.params.id,req.params.followupId);if(result.changes)audit(u,'customer_followup.completed',String(req.params.followupId));return result.changes;})();
    return changed ? res.status(204).end() : res.status(404).json({error:'Open follow-up not found.'});
  });
}
