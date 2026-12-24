/** Tenant-scoped, local work planning: no files, credentials, or automatic device access. */
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { Router, Request, Response, NextFunction } from 'express';
import type Database from 'better-sqlite3';
import type { User } from './workspace.js';
const categories = z.enum(['technical','creative','software','games','content','emerging']);
const create = z.object({ engagementId: z.uuid(), category: categories, title: z.string().trim().min(1).max(160) }).strict();
const task = z.object({ title: z.string().trim().min(1).max(160) }).strict();
const revision=z.number().int().min(0).max(2147483646);
const status = z.object({ status: z.enum(['queued','in_progress','completed']), expectedRevision:revision }).strict();
const checked = z.object({ completed: z.boolean(), expectedRevision:revision }).strict();
export function registerWorkOrderRoutes(router: Router, db: Database.Database, requireUser: (req: Request,res: Response,next: NextFunction) => unknown, findUser: (req: Request) => User | undefined, audit: (u: User, action: string, record: string) => unknown) {
 router.get('/work-orders', requireUser, (req,res) => {
  const category = categories.safeParse(req.query.category); if (!category.success) return res.status(400).json({error:'Choose a valid workstream.'});
  return res.json(db.prepare(`SELECT w.id,w.title,w.status,w.revision,w.category,w.engagement_id,e.title AS engagement,c.name AS customer,
   (SELECT count(*) FROM work_order_tasks t WHERE t.org_id=w.org_id AND t.work_order_id=w.id) AS task_count,
   (SELECT count(*) FROM work_order_tasks t WHERE t.org_id=w.org_id AND t.work_order_id=w.id AND t.completed=1) AS completed_count
   FROM work_orders w JOIN engagements e ON e.org_id=w.org_id AND e.id=w.engagement_id JOIN customers c ON c.org_id=e.org_id AND c.id=e.customer_id
   WHERE w.org_id=? AND w.category=? ORDER BY w.rowid DESC`).all(findUser(req)!.org_id, category.data));
 });
 router.post('/work-orders', requireUser, (req,res) => {
  const u=findUser(req)!; const v=create.safeParse(req.body); if(!v.success)return res.status(400).json({error:'Choose a workstream and engagement and provide a title.'});
  if(!db.prepare('SELECT id FROM engagements WHERE org_id=? AND id=?').get(u.org_id,v.data.engagementId))return res.status(404).json({error:'Engagement not found.'});
  const id=randomUUID(); db.transaction(()=>{db.prepare("INSERT INTO work_orders(id,org_id,engagement_id,category,title,status) VALUES(?,?,?,?,?,'queued')").run(id,u.org_id,v.data.engagementId,v.data.category,v.data.title);audit(u,'work_order.created',id);})(); return res.status(201).json({id});
 });
 router.get('/work-orders/:id/tasks',requireUser,(req,res)=>{const u=findUser(req)!;if(!db.prepare('SELECT id FROM work_orders WHERE org_id=? AND id=?').get(u.org_id,req.params.id))return res.status(404).json({error:'Work order not found.'});return res.json(db.prepare('SELECT id,title,completed,revision FROM work_order_tasks WHERE org_id=? AND work_order_id=? ORDER BY rowid').all(u.org_id,req.params.id));});
 router.post('/work-orders/:id/tasks',requireUser,(req,res)=>{const u=findUser(req)!;const v=task.safeParse(req.body);if(!v.success)return res.status(400).json({error:'Provide a task title.'});if(!db.prepare('SELECT id FROM work_orders WHERE org_id=? AND id=?').get(u.org_id,req.params.id))return res.status(404).json({error:'Work order not found.'});const id=randomUUID();db.transaction(()=>{db.prepare('INSERT INTO work_order_tasks(id,org_id,work_order_id,title) VALUES(?,?,?,?)').run(id,u.org_id,req.params.id,v.data.title);audit(u,'work_task.created',id);})();return res.status(201).json({id});});
 router.post('/work-orders/:id/status',requireUser,(req,res)=>{
  const u=findUser(req)!,v=status.safeParse(req.body);if(!v.success)return res.status(400).json({error:'Choose a valid status and revision.'});
  const result=db.transaction(()=>{
   const current=db.prepare('SELECT revision,status FROM work_orders WHERE org_id=? AND id=?').get(u.org_id,req.params.id) as {revision:number;status:string}|undefined;
   if(!current)return 'missing';if(current.revision!==v.data.expectedRevision)return 'conflict';if(current.status===v.data.status)return 'unchanged';
   db.prepare('UPDATE work_orders SET status=?,revision=revision+1 WHERE org_id=? AND id=?').run(v.data.status,u.org_id,req.params.id);audit(u,'work_order.status_changed',String(req.params.id));return 'saved';
  }).immediate();
  if(result==='missing')return res.status(404).json({error:'Work order not found.'});if(result==='conflict')return res.status(409).json({error:'Work order changed. Refresh before updating.'});return res.status(204).end();
 });
 router.post('/work-orders/:id/tasks/:taskId',requireUser,(req,res)=>{
  const u=findUser(req)!,v=checked.safeParse(req.body);if(!v.success)return res.status(400).json({error:'Choose a valid task state and revision.'});
  const result=db.transaction(()=>{
   const current=db.prepare('SELECT revision,completed FROM work_order_tasks WHERE org_id=? AND work_order_id=? AND id=?').get(u.org_id,req.params.id,req.params.taskId) as {revision:number;completed:number}|undefined;
   if(!current)return 'missing';if(current.revision!==v.data.expectedRevision)return 'conflict';if(current.completed===Number(v.data.completed))return 'unchanged';
   db.prepare('UPDATE work_order_tasks SET completed=?,revision=revision+1 WHERE org_id=? AND work_order_id=? AND id=?').run(Number(v.data.completed),u.org_id,req.params.id,req.params.taskId);audit(u,'work_task.updated',String(req.params.taskId));return 'saved';
  }).immediate();
  if(result==='missing')return res.status(404).json({error:'Task not found.'});if(result==='conflict')return res.status(409).json({error:'Task changed. Reopen the work order before updating.'});return res.status(204).end();
 });
}
