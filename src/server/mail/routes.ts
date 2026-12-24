/** Owner-only synthetic mailbox and audited, tenant-scoped manual work-order links. */
import type { Request, RequestHandler, Router } from 'express';
import type Database from 'better-sqlite3';
import { z } from 'zod';
import type { User } from '../workspace.js';
import { mockMail } from './mock.js';
const linkInput=z.object({workOrderId:z.uuid().nullable(),expectedRevision:z.number().int().min(0).max(2147483647)}).strict();
export function registerMockMail(router:Router, db:Database.Database, requireOwner:RequestHandler, findUser:(req:Request)=>User|undefined, audit:(user:User,action:string,id:string)=>void){
 router.get('/mock-mail',requireOwner,async(req,res)=>{
  const u=findUser(req)!;
  const links=db.prepare('SELECT message_id,work_order_id FROM mock_mail_links WHERE org_id=?').all(u.org_id) as {message_id:string;work_order_id:string}[];
  const revisions=db.prepare('SELECT message_id,revision FROM mock_mail_link_revisions WHERE org_id=?').all(u.org_id) as {message_id:string;revision:number}[];
  const orders=db.prepare('SELECT id,title,category FROM work_orders WHERE org_id=? ORDER BY rowid DESC').all(u.org_id);
  return res.json({messages:(await mockMail.listMessages()).map(m=>({...m,workOrderId:links.find(l=>l.message_id===m.id)?.work_order_id??null,revision:revisions.find(r=>r.message_id===m.id)?.revision??0})),workOrders:orders});
 });
 router.post('/mock-mail/:id/link',requireOwner,async(req,res)=>{
  const u=findUser(req)!, id=String(req.params.id), input=linkInput.safeParse(req.body);
  if(!input.success)return res.status(400).json({error:'Choose a valid work order and revision.'});
  if(!await mockMail.getMessage(id))return res.status(404).json({error:'Synthetic message not found.'});
  const {workOrderId,expectedRevision}=input.data;
  const result=db.transaction(()=>{
   const existing=db.prepare('SELECT work_order_id FROM mock_mail_links WHERE org_id=? AND message_id=?').get(u.org_id,id) as {work_order_id:string}|undefined;
   // Revisions survive unlinking, preventing stale writes even if the old target returns.
   const revision=(db.prepare('SELECT revision FROM mock_mail_link_revisions WHERE org_id=? AND message_id=?').get(u.org_id,id) as {revision:number}|undefined)?.revision??0;
   if(revision!==expectedRevision)return 'conflict';
   if(workOrderId && !db.prepare('SELECT id FROM work_orders WHERE org_id=? AND id=?').get(u.org_id,workOrderId))return 'missing';
   if(workOrderId===(existing?.work_order_id??null))return 'unchanged';
   if(revision===2147483647)return 'conflict';
   if(workOrderId)db.prepare('INSERT INTO mock_mail_links(org_id,message_id,work_order_id) VALUES(?,?,?) ON CONFLICT(org_id,message_id) DO UPDATE SET work_order_id=excluded.work_order_id').run(u.org_id,id,workOrderId);
   else db.prepare('DELETE FROM mock_mail_links WHERE org_id=? AND message_id=?').run(u.org_id,id);
   db.prepare('INSERT INTO mock_mail_link_revisions(org_id,message_id,revision) VALUES(?,?,?) ON CONFLICT(org_id,message_id) DO UPDATE SET revision=excluded.revision').run(u.org_id,id,revision+1);
   audit(u,workOrderId?'mock_mail.linked':'mock_mail.unlinked',id);return 'saved';
  }).immediate();
  if(result==='conflict')return res.status(409).json({error:'Link changed. Refresh before updating.'});
  if(result==='missing')return res.status(404).json({error:'Work order not found.'});
  return res.status(204).end();
 });
}
