/** Owner-only synthetic mailbox and audited, tenant-scoped manual work-order links. */
import type { Request, RequestHandler, Router } from 'express';
import type Database from 'better-sqlite3';
import { z } from 'zod';
import type { User } from '../workspace.js';
import type { MailReader, MailboxId } from './provider.js';
const requestLinkInput=z.object({requestId:z.uuid().nullable(),expectedRevision:z.number().int().min(0).max(2147483647)}).strict();
const linkInput=z.object({workOrderId:z.uuid().nullable(),expectedRevision:z.number().int().min(0).max(2147483647)}).strict();
export function registerMockMail(router:Router, db:Database.Database, requireOwner:RequestHandler, findUser:(req:Request)=>User|undefined, audit:(user:User,action:string,id:string)=>void, mail:MailReader){
 // Mailbox grants confer synthetic read access only, never linking or sending.
 router.get('/mock-mail/boxes/:box', (req,res,next)=>{
  const u=findUser(req); if(!u)return res.status(401).json({error:'Sign in to continue.'});
  const box=String(req.params.box); if(!['inbox','studio'].includes(box))return res.status(404).json({error:'Mailbox not found.'});
  if(u.role!=='owner'&&!db.prepare('SELECT 1 FROM mock_mail_read_grants WHERE org_id=? AND user_id=? AND mailbox_id=?').get(u.org_id,u.id,box))return res.status(403).json({error:'Mailbox access required.'});
  res.locals.mailbox=box as MailboxId; return next();
 },async(_req,res)=>res.json({messages:await mail.listMessages(res.locals.mailbox as MailboxId)}));
 router.get('/mock-mail/grants',requireOwner,(req,res)=>{const u=findUser(req)!;return res.json(db.prepare('SELECT user_id,mailbox_id FROM mock_mail_read_grants WHERE org_id=? ORDER BY user_id,mailbox_id').all(u.org_id));});
 router.post('/mock-mail/grants',requireOwner,(req,res)=>{
  const u=findUser(req)!, v=z.object({userId:z.uuid(),mailboxId:z.enum(['inbox','studio']),allow:z.boolean()}).strict().safeParse(req.body);
  if(!v.success)return res.status(400).json({error:'Choose a user, mailbox and permission.'});
  const {userId,mailboxId,allow}=v.data;
  const changed=db.transaction(()=>{
   const target=db.prepare("SELECT id FROM users WHERE id=? AND org_id=? AND access_role='viewer' AND is_active=1").get(userId,u.org_id);
   if(!target)return false;
   const result=allow?db.prepare('INSERT OR IGNORE INTO mock_mail_read_grants(org_id,user_id,mailbox_id) VALUES(?,?,?)').run(u.org_id,userId,mailboxId):db.prepare('DELETE FROM mock_mail_read_grants WHERE org_id=? AND user_id=? AND mailbox_id=?').run(u.org_id,userId,mailboxId);
   if(result.changes)audit(u,allow?'mock_mail.read_granted':'mock_mail.read_revoked',`${mailboxId}:${userId}`);
   return true;
  }).immediate();
  if(!changed)return res.status(404).json({error:'Active viewer not found.'});
  return res.status(204).end();
 });
 // Simulation only: these flags authorize no actual sending and confer no read access.
 router.get('/mock-mail/send-as-grants',requireOwner,(req,res)=>{const u=findUser(req)!;return res.json(db.prepare('SELECT user_id,mailbox_id FROM mock_mail_send_as_grants WHERE org_id=? ORDER BY user_id,mailbox_id').all(u.org_id));});
 router.post('/mock-mail/send-as-grants',requireOwner,(req,res)=>{
  const u=findUser(req)!,v=z.object({userId:z.uuid(),mailboxId:z.enum(['inbox','studio']),allow:z.boolean()}).strict().safeParse(req.body);
  if(!v.success)return res.status(400).json({error:'Choose a user, mailbox and permission.'});
  const {userId,mailboxId,allow}=v.data;
  const found=db.transaction(()=>{
   if(!db.prepare("SELECT 1 FROM users WHERE id=? AND org_id=? AND access_role='viewer' AND is_active=1").get(userId,u.org_id))return false;
   const result=allow?db.prepare('INSERT OR IGNORE INTO mock_mail_send_as_grants(org_id,user_id,mailbox_id) VALUES(?,?,?)').run(u.org_id,userId,mailboxId):db.prepare('DELETE FROM mock_mail_send_as_grants WHERE org_id=? AND user_id=? AND mailbox_id=?').run(u.org_id,userId,mailboxId);
   if(result.changes)audit(u,allow?'mock_mail.send_as_granted':'mock_mail.send_as_revoked',`${mailboxId}:${userId}`);return true;
  }).immediate();
  if(!found)return res.status(404).json({error:'Active viewer not found.'});return res.status(204).end();
 });
 router.get('/mock-mail',requireOwner,async(req,res)=>{
  const u=findUser(req)!;
  const links=db.prepare('SELECT message_id,work_order_id FROM mock_mail_links WHERE org_id=?').all(u.org_id) as {message_id:string;work_order_id:string}[];
  const revisions=db.prepare('SELECT message_id,revision FROM mock_mail_link_revisions WHERE org_id=?').all(u.org_id) as {message_id:string;revision:number}[];
  const orders=db.prepare('SELECT id,title,category FROM work_orders WHERE org_id=? ORDER BY rowid DESC').all(u.org_id);
  const requests=db.prepare('SELECT id,subject FROM service_requests WHERE org_id=? ORDER BY rowid DESC').all(u.org_id);
  const requestLinks=db.prepare('SELECT message_id,request_id,revision FROM mock_mail_request_links WHERE org_id=?').all(u.org_id) as {message_id:string;request_id:string|null;revision:number}[];
  return res.json({messages:(await mail.listMessages('inbox')).map(m=>({...m,workOrderId:links.find(l=>l.message_id===m.id)?.work_order_id??null,revision:revisions.find(r=>r.message_id===m.id)?.revision??0,requestId:requestLinks.find(l=>l.message_id===m.id)?.request_id??null,requestRevision:requestLinks.find(l=>l.message_id===m.id)?.revision??0})),workOrders:orders,requests});
 });
 router.post('/mock-mail/:id/request-link',requireOwner,async(req,res)=>{
  const u=findUser(req)!, id=String(req.params.id), input=requestLinkInput.safeParse(req.body);
  if(!input.success)return res.status(400).json({error:'Choose a valid request and revision.'});
  if(!await mail.getMessage('inbox',id))return res.status(404).json({error:'Synthetic message not found.'});
  const {requestId,expectedRevision}=input.data;
  const result=db.transaction(()=>{
   const existing=db.prepare('SELECT request_id,revision FROM mock_mail_request_links WHERE org_id=? AND message_id=?').get(u.org_id,id) as {request_id:string|null;revision:number}|undefined;
   const revision=existing?.revision??0;
   if(revision!==expectedRevision)return 'conflict';
   if(requestId&&!db.prepare('SELECT 1 FROM service_requests WHERE org_id=? AND id=?').get(u.org_id,requestId))return 'missing';
   if(requestId===(existing?.request_id??null))return 'unchanged';
   if(revision===2147483647)return 'conflict';
   db.prepare('INSERT INTO mock_mail_request_links(org_id,message_id,request_id,revision) VALUES(?,?,?,?) ON CONFLICT(org_id,message_id) DO UPDATE SET request_id=excluded.request_id,revision=excluded.revision').run(u.org_id,id,requestId,revision+1);
   audit(u,requestId?'mock_mail.request_linked':'mock_mail.request_unlinked',id);return 'saved';
  }).immediate();
  if(result==='conflict')return res.status(409).json({error:'Request link changed. Refresh before updating.'});
  if(result==='missing')return res.status(404).json({error:'Request not found.'});
  return res.status(204).end();
 });
 router.post('/mock-mail/:id/link',requireOwner,async(req,res)=>{
  const u=findUser(req)!, id=String(req.params.id), input=linkInput.safeParse(req.body);
  if(!input.success)return res.status(400).json({error:'Choose a valid work order and revision.'});
  if(!await mail.getMessage('inbox',id))return res.status(404).json({error:'Synthetic message not found.'});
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
