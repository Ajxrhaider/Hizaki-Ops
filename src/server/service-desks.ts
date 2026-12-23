/** Service details never grant device access, send approvals or process files. */
import type { Request, RequestHandler, Router } from 'express';
import type Database from 'better-sqlite3';
import { z } from 'zod';
import type { User } from './workspace.js';
const category=z.enum(['technical','creative']);
const stages={technical:['received','diagnosing','awaiting_approval','in_service','ready','handed_over'],creative:['discovery','production','review','approved','delivered']} as const;
const input=z.object({item:z.string().trim().min(1).max(160),summary:z.string().trim().min(1).max(2000),stage:z.string().max(40),expectedVersion:z.number().int().min(0).max(2147483646)}).strict();
export function registerServiceDesks(router:Router,db:Database.Database,requireUser:RequestHandler,findUser:(req:Request)=>User|undefined,audit:(user:User,action:string,id:string)=>void){
 router.get('/service-desks/:category',requireUser,(req,res)=>{
  const c=category.safeParse(req.params.category);if(!c.success)return res.status(404).json({error:'Service desk not found.'});const u=findUser(req)!;
  return res.json(db.prepare(`SELECT w.id,w.title,e.title AS engagement,c.name AS customer,d.stage,d.version
   FROM work_orders w JOIN engagements e ON e.id=w.engagement_id AND e.org_id=w.org_id JOIN customers c ON c.id=e.customer_id AND c.org_id=e.org_id
   LEFT JOIN service_details d ON d.work_order_id=w.id AND d.org_id=w.org_id AND d.category=w.category
   WHERE w.org_id=? AND w.category=? ORDER BY w.rowid DESC`).all(u.org_id,c.data));
 });
 router.get('/service-desks/:category/:id',requireUser,(req,res)=>{
  const c=category.safeParse(req.params.category);if(!c.success)return res.status(404).json({error:'Service desk not found.'});const u=findUser(req)!;
  const order=db.prepare('SELECT id,title FROM work_orders WHERE org_id=? AND id=? AND category=?').get(u.org_id,req.params.id,c.data);
  if(!order)return res.status(404).json({error:'Work order not found.'});
  return res.json({order,details:db.prepare('SELECT item,summary,stage,version,updated_at FROM service_details WHERE org_id=? AND work_order_id=? AND category=?').get(u.org_id,req.params.id,c.data) ?? null});
 });
 router.post('/service-desks/:category/:id',requireUser,(req,res)=>{
  const c=category.safeParse(req.params.category);if(!c.success)return res.status(404).json({error:'Service desk not found.'});const v=input.safeParse(req.body);
  if(!v.success||!stages[c.data].some(stage=>stage===v.data.stage))return res.status(400).json({error:'Check the details, stage and revision.'});
  const u=findUser(req)!, order=String(req.params.id);
  const result=db.transaction(()=>{
   if(!db.prepare('SELECT id FROM work_orders WHERE org_id=? AND id=? AND category=?').get(u.org_id,order,c.data))return 'missing';
   const existing=db.prepare('SELECT version FROM service_details WHERE org_id=? AND work_order_id=?').get(u.org_id,order) as {version:number}|undefined;
   if((existing?.version??0)!==v.data.expectedVersion)return 'conflict';
   if(existing)db.prepare('UPDATE service_details SET item=?,summary=?,stage=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE org_id=? AND work_order_id=?').run(v.data.item,v.data.summary,v.data.stage,u.org_id,order);
   else db.prepare('INSERT INTO service_details(org_id,work_order_id,category,item,summary,stage,version) VALUES(?,?,?,?,?,?,1)').run(u.org_id,order,c.data,v.data.item,v.data.summary,v.data.stage);
   audit(u,`${c.data}_desk.saved`,order);return 'saved';
  }).immediate();
  if(result==='missing')return res.status(404).json({error:'Work order not found.'});
  if(result==='conflict')return res.status(409).json({error:'This record changed since you opened it. Reload before saving; your edits have not been applied.'});
  return res.json({version:v.data.expectedVersion+1});
 });
}
