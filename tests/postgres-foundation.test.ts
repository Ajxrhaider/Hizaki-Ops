/** Real PostgreSQL engine in-process, using synthetic data only; no hosted service. */
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
const db = new PGlite();
const orgA=randomUUID(), orgB=randomUUID(), customerA=randomUUID(), customerB=randomUUID(), engagementA=randomUUID(), userA=randomUUID();
beforeAll(async()=>{
 for (const name of ['001_workspace_foundation.sql','002_customer_followups.sql','003_service_desks.sql','004_followup_queue.sql']) await db.exec(readFileSync(new URL(`../migrations/postgres/${name}`,import.meta.url),'utf8'));
 await db.query('INSERT INTO hizaki.organizations(id,name) VALUES($1,$2),($3,$4)',[orgA,'Synthetic A',orgB,'Synthetic B']);
 await db.query("INSERT INTO hizaki.users(id,org_id,email,password_hash,access_role) VALUES($1,$2,'owner@example.test','synthetic','owner')",[userA,orgA]);
 await db.query("INSERT INTO hizaki.customers(id,org_id,name,email) VALUES($1,$2,'A','a@example.test'),($3,$4,'B','b@example.test')",[customerA,orgA,customerB,orgB]);
 await db.query("INSERT INTO hizaki.engagements(id,org_id,customer_id,title,status) VALUES($1,$2,$3,'Project','active')",[engagementA,orgA,customerA]);
});
afterAll(async()=>db.close());
describe('isolated PostgreSQL foundation',()=>{
 it('rejects cross-tenant references and mismatched invoice customers',async()=>{
  const work=randomUUID(); await db.query("INSERT INTO hizaki.work_orders(id,org_id,engagement_id,category,title,status) VALUES($1,$2,$3,'technical','Test','queued')",[work,orgA,engagementA]);
  await expect(db.query("INSERT INTO hizaki.service_details(org_id,work_order_id,category,item,summary,stage,version) VALUES($1,$2,'creative','test','test','review',1)",[orgA,work])).rejects.toThrow();
  await expect(db.query("INSERT INTO hizaki.service_details(org_id,work_order_id,category,item,summary,stage,version) VALUES($1,$2,'technical','test','test','received',1)",[orgB,work])).rejects.toThrow();
  await expect(db.query("INSERT INTO hizaki.customer_notes(id,org_id,customer_id,body) VALUES($1,$2,$3,'private')",[randomUUID(),orgB,customerA])).rejects.toThrow();
  await expect(db.query("INSERT INTO hizaki.tickets(id,org_id,customer_id,subject,status) VALUES($1,$2,$3,'test','open')",[randomUUID(),orgB,customerA])).rejects.toThrow();
  await expect(db.query("INSERT INTO hizaki.invoices(id,org_id,customer_id,engagement_id,currency,tax_basis_points,subtotal_minor,tax_minor,total_minor,request_key) VALUES($1,$2,$3,$4,'NGN',0,100,0,100,$5)",[randomUUID(),orgB,customerB,engagementA,randomUUID()])).rejects.toThrow();
  await expect(db.query("INSERT INTO hizaki.audit_events(id,org_id,actor_id,action,record_id) VALUES($1,$2,$3,'test',$4)",[randomUUID(),orgB,userA,randomUUID()])).rejects.toThrow();
 });
 it('keeps money exact and enforces totals, ranges and request-key uniqueness',async()=>{
  const id=randomUUID(), key=randomUUID();
  const insert="INSERT INTO hizaki.invoices(id,org_id,customer_id,engagement_id,currency,tax_basis_points,subtotal_minor,tax_minor,total_minor,request_key) VALUES($1,$2,$3,$4,'NGN',750,3750,281,$5,$6)";
  await expect(db.query(insert,[id,orgA,customerA,engagementA,4030,key])).rejects.toThrow();
  await db.query(insert,[id,orgA,customerA,engagementA,4031,key]);
  await expect(db.query(insert,[randomUUID(),orgA,customerA,engagementA,4031,key])).rejects.toThrow();
  const row=await db.query<{total_minor:string}>('SELECT total_minor::text FROM hizaki.invoices WHERE id=$1',[id]); expect(row.rows[0]?.total_minor).toBe('4031');
  await expect(db.query('INSERT INTO hizaki.payments(id,org_id,invoice_id,amount_minor,request_key) VALUES($1,$2,$3,$4,$5)',[randomUUID(),orgA,id,-1,randomUUID()])).rejects.toThrow();
 });
 it('enables row security and denies an unprivileged client schema access',async()=>{
  const r=await db.query<{count:string}>("SELECT count(*)::text AS count FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='hizaki' AND c.relkind='r' AND NOT c.relrowsecurity");expect(r.rows[0]?.count).toBe('0');
  await db.exec('CREATE ROLE synthetic_client; SET ROLE synthetic_client');
  try {await expect(db.query('SELECT * FROM hizaki.customers')).rejects.toThrow();} finally {await db.exec('RESET ROLE');}
  // RLS still denies all rows when a test role is explicitly given read privileges.
  await db.exec('GRANT USAGE ON SCHEMA hizaki TO synthetic_client; GRANT SELECT ON hizaki.customers TO synthetic_client; SET ROLE synthetic_client');
  try {const rows=await db.query('SELECT id FROM hizaki.customers');expect(rows.rows).toEqual([]);} finally {await db.exec('RESET ROLE');}
 });
 it('rolls business and audit writes back together on failure',async()=>{
  const id=randomUUID();
  await expect(db.transaction(async tx=>{
   await tx.query("INSERT INTO hizaki.leads(id,org_id,name,email,status) VALUES($1,$2,'Test','test@example.test','new')",[id,orgA]);
   await tx.query("INSERT INTO hizaki.audit_events(id,org_id,actor_id,action,record_id) VALUES($1,$2,$3,'lead.created',$4)",[randomUUID(),orgB,userA,id]);
  })).rejects.toThrow();
  const rows=await db.query('SELECT id FROM hizaki.leads WHERE id=$1',[id]);expect(rows.rows).toEqual([]);
 });
});
