/** Upgrade a synthetic v1 database in place without resetting existing records. */
import { it, expect, vi } from 'vitest';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { openWorkspace } from '../src/server/workspace.js';
it('migrates v1 to v18 while preserving existing workspaces', () => {
 const dir = mkdtempSync(join(tmpdir(),'hizaki-migrate-')); const path = join(dir,'test.sqlite');
 try {
  const original = new Database(path); original.exec(readFileSync(new URL('../migrations/001_workspace.sql', import.meta.url),'utf8')); original.pragma('user_version=1'); original.prepare('INSERT INTO organizations VALUES(?,?)').run('org','Existing workspace'); original.prepare("INSERT INTO users VALUES(?,?,?,?,?)").run('user','org','owner@example.test','synthetic-hash','owner'); original.prepare("INSERT INTO leads(id,org_id,name,email,status) VALUES('lead','org','Preserved','preserved@example.test','new')").run(); original.close();
  const upgraded = openWorkspace(path); expect(upgraded.pragma('user_version',{simple:true})).toBe(18); expect(upgraded.prepare("SELECT name FROM leads WHERE id='lead'").get()).toEqual({name:'Preserved'}); expect(upgraded.prepare('SELECT name FROM organizations WHERE id=?').get('org')).toEqual({name:'Existing workspace'}); expect(upgraded.prepare('SELECT access_role FROM users WHERE id=?').get('user')).toEqual({access_role:'owner'}); expect(upgraded.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='payments'").get()).toEqual({name:'payments'}); upgraded.close();
 } finally { rmSync(dir,{recursive:true,force:true}); }
});

for (const existingColumn of [false,true]) it(`repairs version 4 when is_active ${existingColumn ? 'exists' : 'is absent'}`, () => {
 const dir=mkdtempSync(join(tmpdir(),'hizaki-v4-')); const path=join(dir,'test.sqlite');
 try {
  const original=new Database(path);
  for (const migration of ['001_workspace.sql','002_billing.sql','003_work_orders.sql','004_team.sql']) {
   let sql=readFileSync(new URL(`../migrations/${migration}`,import.meta.url),'utf8');
   if(migration==='004_team.sql'&&!existingColumn)sql=sql.replace(/ALTER TABLE users ADD COLUMN is_active[^;]+;/,'');
   original.exec(sql);
  }
  original.prepare('INSERT INTO organizations VALUES(?,?)').run('org','Existing workspace');
  original.prepare("INSERT INTO users(id,org_id,email,password_hash,role) VALUES(?,?,?,?,?)").run('user','org','owner@example.test','synthetic-hash','owner');
  original.pragma('user_version=4');original.close();
  const upgraded=openWorkspace(path);expect(upgraded.pragma('user_version',{simple:true})).toBe(18);
  expect(upgraded.prepare('SELECT email,access_role,is_active FROM users WHERE id=?').get('user')).toEqual({email:'owner@example.test',access_role:'owner',is_active:1});
  upgraded.close();
 } finally {rmSync(dir,{recursive:true,force:true});}
});

it('backs up and restores a synthetic v8 copy around the mock mail migration', async () => {
 const dir=mkdtempSync(join(tmpdir(),'hizaki-v8-recovery-'));
 const originalPath=join(dir,'original.sqlite'), backupPath=join(dir,'backup.sqlite'), copyPath=join(dir,'migration-copy.sqlite'), restoredPath=join(dir,'restored.sqlite');
 try {
  // Use only isolated synthetic files. Never open the developer's workspace database.
  const original=new Database(originalPath);original.pragma('foreign_keys=ON');
  for(const migration of ['001_workspace.sql','002_billing.sql','003_work_orders.sql','004_team.sql','005_repair_team_active.sql','006_customer_followups.sql','007_service_desks.sql','008_followup_queue.sql']) original.exec(readFileSync(new URL(`../migrations/${migration}`,import.meta.url),'utf8'));
  original.pragma('user_version=8');
  original.prepare('INSERT INTO organizations VALUES(?,?)').run('org','Synthetic workspace');
  original.prepare("INSERT INTO users(id,org_id,email,password_hash,role) VALUES(?,?,?,?,?)").run('user','org','owner@example.test','synthetic-hash','owner');
  original.prepare("INSERT INTO leads(id,org_id,name,email,status) VALUES(?,?,?,?,?)").run('lead','org','Synthetic lead','lead@example.test','new');
  original.prepare("INSERT INTO customers(id,org_id,name,email) VALUES(?,?,?,?)").run('customer','org','Synthetic customer','customer@example.test');
  await original.backup(backupPath);await original.backup(copyPath);original.close();
  const upgraded=openWorkspace(copyPath);
  expect(upgraded.pragma('user_version',{simple:true})).toBe(18);
  expect(upgraded.prepare('SELECT name FROM leads WHERE id=?').get('lead')).toEqual({name:'Synthetic lead'});
  expect(upgraded.prepare('SELECT name FROM customers WHERE id=?').get('customer')).toEqual({name:'Synthetic customer'});
  expect(upgraded.pragma('foreign_key_check')).toEqual([]);
  expect(upgraded.pragma('integrity_check',{simple:true})).toBe('ok');upgraded.close();
  // Restore into a separate file, never over the source. This is not a production restore procedure.
  const backup=new Database(backupPath,{readonly:true});await backup.backup(restoredPath);backup.close();
  const restored=new Database(restoredPath,{readonly:true});
  expect(restored.pragma('user_version',{simple:true})).toBe(8);
  expect(restored.prepare('SELECT name FROM leads WHERE id=?').get('lead')).toEqual({name:'Synthetic lead'});
  expect(restored.prepare('SELECT name FROM customers WHERE id=?').get('customer')).toEqual({name:'Synthetic customer'});
  expect(restored.prepare("SELECT name FROM sqlite_master WHERE name='mock_mail_links'").get()).toBeUndefined();
  expect(restored.pragma('integrity_check',{simple:true})).toBe('ok');restored.close();
 } finally {rmSync(dir,{recursive:true,force:true});}
});

it('upgrades an isolated v9 database without losing existing mock links',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'hizaki-v9-upgrade-')), source=join(dir,'source.sqlite'), backup=join(dir,'backup.sqlite');
 try{
  const old=new Database(source);old.pragma('foreign_keys=ON');
  for(const file of ['001_workspace.sql','002_billing.sql','003_work_orders.sql','004_team.sql','005_repair_team_active.sql','006_customer_followups.sql','007_service_desks.sql','008_followup_queue.sql','009_mock_mail_links.sql'])old.exec(readFileSync(new URL(`../migrations/${file}`,import.meta.url),'utf8'));
  old.pragma('user_version=9');
  old.prepare('INSERT INTO organizations VALUES(?,?)').run('org','Synthetic');
  old.prepare('INSERT INTO customers(id,org_id,name,email) VALUES(?,?,?,?)').run('customer','org','Synthetic','example@example.test');
  old.prepare("INSERT INTO engagements(id,org_id,customer_id,title,status) VALUES(?,?,?,?,'active')").run('engagement','org','customer','Synthetic');
  old.prepare("INSERT INTO work_orders(id,org_id,engagement_id,category,title,status) VALUES(?,?,?,'technical',?,'queued')").run('order','org','engagement','Synthetic');
  old.prepare('INSERT INTO mock_mail_links VALUES(?,?,?)').run('org','mock-repair','order');
  await old.backup(backup);old.close();
  const upgraded=openWorkspace(source);
  expect(upgraded.pragma('user_version',{simple:true})).toBe(18);
  expect(upgraded.prepare('SELECT work_order_id FROM mock_mail_links WHERE org_id=? AND message_id=?').get('org','mock-repair')).toEqual({work_order_id:'order'});
  expect(upgraded.prepare('SELECT revision FROM mock_mail_link_revisions WHERE org_id=? AND message_id=?').get('org','mock-repair')).toEqual({revision:1});
  expect(upgraded.pragma('foreign_key_check')).toEqual([]);upgraded.close();
  const restored=new Database(backup,{readonly:true});expect(restored.pragma('user_version',{simple:true})).toBe(9);expect(restored.prepare('SELECT work_order_id FROM mock_mail_links').get()).toEqual({work_order_id:'order'});restored.close();
 }finally{rmSync(dir,{recursive:true,force:true});}
});

it('backs up and upgrades a synthetic v10 database preserving existing records and links', async()=>{
 const dir=mkdtempSync(join(tmpdir(),'hizaki-v10-upgrade-')), path=join(dir,'v10.sqlite'), backupPath=join(dir,'backup.sqlite');
 try {
  const old=new Database(path); old.pragma('foreign_keys=ON');
  for(const file of ['001_workspace.sql','002_billing.sql','003_work_orders.sql','004_team.sql','005_repair_team_active.sql','006_customer_followups.sql','007_service_desks.sql','008_followup_queue.sql','009_mock_mail_links.sql','010_mock_mail_revisions.sql']) old.exec(readFileSync(new URL(`../migrations/${file}`,import.meta.url),'utf8'));
  old.pragma('user_version=10'); old.prepare('INSERT INTO organizations VALUES(?,?)').run('org','Synthetic');
  old.prepare("INSERT INTO users(id,org_id,email,password_hash,role) VALUES(?,?,?,?,?)").run('user','org','test@example.test','synthetic','owner');
  old.prepare("INSERT INTO leads(id,org_id,name,email,status) VALUES(?,?,?,?,'new')").run('lead','org','Lead','lead@example.test');
  old.prepare('INSERT INTO customers(id,org_id,name,email) VALUES(?,?,?,?)').run('customer','org','Customer','customer@example.test');
  old.prepare("INSERT INTO engagements(id,org_id,customer_id,title,status) VALUES(?,?,?,?,'active')").run('eng','org','customer','Engagement');
  old.prepare("INSERT INTO work_orders(id,org_id,engagement_id,category,title,status) VALUES(?,?,?,'technical',?,'queued')").run('order','org','eng','Work');
  old.prepare('INSERT INTO mock_mail_links VALUES(?,?,?)').run('org','mock-repair','order');
  old.prepare('INSERT INTO mock_mail_link_revisions VALUES(?,?,?)').run('org','mock-repair',2);
  await old.backup(backupPath);old.close();
  const upgraded=openWorkspace(path);expect(upgraded.pragma('user_version',{simple:true})).toBe(18);
  expect(upgraded.prepare('SELECT name FROM leads WHERE id=?').get('lead')).toEqual({name:'Lead'});
  expect(upgraded.prepare('SELECT name FROM customers WHERE id=?').get('customer')).toEqual({name:'Customer'});
  expect(upgraded.prepare('SELECT work_order_id FROM mock_mail_links WHERE message_id=?').get('mock-repair')).toEqual({work_order_id:'order'});
  expect(upgraded.pragma('foreign_key_check')).toEqual([]);expect(upgraded.pragma('integrity_check',{simple:true})).toBe('ok');upgraded.close();
  const restored=new Database(backupPath,{readonly:true});expect(restored.pragma('user_version',{simple:true})).toBe(10);expect(restored.prepare('SELECT name FROM customers WHERE id=?').get('customer')).toEqual({name:'Customer'});restored.close();
 } finally {rmSync(dir,{recursive:true,force:true});}
});

it('upgrades a synthetic v11 request and removes only inactive mailbox grants',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'hizaki-v11-upgrade-')),path=join(dir,'source.sqlite'),backup=join(dir,'backup.sqlite');
 try {
  const old=new Database(path);old.pragma('foreign_keys=ON');
  for(const file of ['001_workspace.sql','002_billing.sql','003_work_orders.sql','004_team.sql','005_repair_team_active.sql','006_customer_followups.sql','007_service_desks.sql','008_followup_queue.sql','009_mock_mail_links.sql','010_mock_mail_revisions.sql','011_requests_and_mock_mail_access.sql'])old.exec(readFileSync(new URL(`../migrations/${file}`,import.meta.url),'utf8'));
  old.pragma('user_version=11');old.prepare('INSERT INTO organizations VALUES(?,?)').run('org','Synthetic');
  for(const [id,active] of [['active',1],['inactive',0]] as const)old.prepare("INSERT INTO users(id,org_id,email,password_hash,role,access_role,is_active) VALUES(?,?,?,?,'owner','viewer',?)").run(id,'org',`${id}@example.test`,'synthetic',active);
  old.prepare('INSERT INTO service_requests(id,org_id,requester_name,requester_email,subject) VALUES(?,?,?,?,?)').run('request','org','Example','person@example.test','Preserved request');
  old.prepare('INSERT INTO mock_mail_read_grants VALUES(?,?,?)').run('org','active','studio');old.prepare('INSERT INTO mock_mail_read_grants VALUES(?,?,?)').run('org','inactive','inbox');
  await old.backup(backup);old.close();
  const upgraded=openWorkspace(path);expect(upgraded.pragma('user_version',{simple:true})).toBe(18);
  expect(upgraded.prepare('SELECT subject FROM service_requests').get()).toEqual({subject:'Preserved request'});
  expect(upgraded.prepare('SELECT stage,revision FROM request_workflow').get()).toEqual({stage:'new',revision:0});
  expect(upgraded.prepare('SELECT user_id,mailbox_id FROM mock_mail_read_grants').all()).toEqual([{user_id:'active',mailbox_id:'studio'}]);
  expect(upgraded.pragma('foreign_key_check')).toEqual([]);expect(upgraded.pragma('integrity_check',{simple:true})).toBe('ok');upgraded.close();
  const source=new Database(backup,{readonly:true});expect(source.pragma('user_version',{simple:true})).toBe(11);expect(source.prepare('SELECT COUNT(*) AS n FROM mock_mail_read_grants').get()).toEqual({n:2});source.close();
 }finally{rmSync(dir,{recursive:true,force:true});}
});

it('upgrades a synthetic v13 backup without changing requests, customers or mail links',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'hizaki-v13-')),path=join(dir,'source.sqlite'),backup=join(dir,'backup.sqlite');
 try{
  const old=new Database(path);old.pragma('foreign_keys=ON');
  for(const file of ['001_workspace.sql','002_billing.sql','003_work_orders.sql','004_team.sql','005_repair_team_active.sql','006_customer_followups.sql','007_service_desks.sql','008_followup_queue.sql','009_mock_mail_links.sql','010_mock_mail_revisions.sql','011_requests_and_mock_mail_access.sql','012_revoke_inactive_mock_grants.sql','013_request_workflow.sql'])old.exec(readFileSync(new URL(`../migrations/${file}`,import.meta.url),'utf8'));
  old.pragma('user_version=13');old.prepare('INSERT INTO organizations VALUES(?,?)').run('org','Synthetic');
  old.prepare('INSERT INTO customers(id,org_id,name,email) VALUES(?,?,?,?)').run('customer','org','Customer','customer@example.test');
  old.prepare('INSERT INTO service_requests(id,org_id,requester_name,requester_email,subject) VALUES(?,?,?,?,?)').run('request','org','Example','example@example.test','Subject');
  old.prepare('INSERT INTO request_workflow(org_id,request_id,customer_id) VALUES(?,?,?)').run('org','request','customer');await old.backup(backup);old.close();
  const upgraded=openWorkspace(path);expect(upgraded.pragma('user_version',{simple:true})).toBe(18);expect(upgraded.prepare('SELECT customer_id FROM request_workflow').get()).toEqual({customer_id:'customer'});expect(upgraded.prepare('SELECT name FROM customers').get()).toEqual({name:'Customer'});expect(upgraded.pragma('foreign_key_check')).toEqual([]);expect(upgraded.pragma('integrity_check',{simple:true})).toBe('ok');upgraded.close();
  const snapshot=new Database(backup,{readonly:true});expect(snapshot.pragma('user_version',{simple:true})).toBe(13);expect(snapshot.prepare('SELECT subject FROM service_requests').get()).toEqual({subject:'Subject'});snapshot.close();
 }finally{rmSync(dir,{recursive:true,force:true});}
});

it('upgrades synthetic v15 work orders with revision zero and preserves data',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'hizaki-v15-')),path=join(dir,'source.sqlite'),backup=join(dir,'backup.sqlite');
 try{
  const old=new Database(path);old.pragma('foreign_keys=ON');
  for(const file of ['001_workspace.sql','002_billing.sql','003_work_orders.sql','004_team.sql','005_repair_team_active.sql','006_customer_followups.sql','007_service_desks.sql','008_followup_queue.sql','009_mock_mail_links.sql','010_mock_mail_revisions.sql','011_requests_and_mock_mail_access.sql','012_revoke_inactive_mock_grants.sql','013_request_workflow.sql','014_mock_mail_request_links.sql','015_mock_send_as_grants.sql'])old.exec(readFileSync(new URL(`../migrations/${file}`,import.meta.url),'utf8'));
  old.pragma('user_version=15');old.prepare('INSERT INTO organizations VALUES(?,?)').run('org','Synthetic');
  old.prepare('INSERT INTO customers(id,org_id,name,email) VALUES(?,?,?,?)').run('customer','org','Customer','customer@example.test');
  old.prepare("INSERT INTO engagements(id,org_id,customer_id,title,status) VALUES(?,?,?,?,'active')").run('eng','org','customer','Synthetic');
  old.prepare("INSERT INTO work_orders(id,org_id,engagement_id,category,title,status) VALUES(?,?,?,'technical',?,'in_progress')").run('order','org','eng','Preserved');
  old.prepare('INSERT INTO work_order_tasks(id,org_id,work_order_id,title,completed) VALUES(?,?,?,?,?)').run('task','org','order','Task',1);
  await old.backup(backup);old.close();
  const upgraded=openWorkspace(path);expect(upgraded.pragma('user_version',{simple:true})).toBe(18);
  expect(upgraded.prepare('SELECT title,status,revision FROM work_orders').get()).toEqual({title:'Preserved',status:'in_progress',revision:0});
  expect(upgraded.prepare('SELECT title,completed,revision FROM work_order_tasks').get()).toEqual({title:'Task',completed:1,revision:0});
  expect(upgraded.pragma('integrity_check',{simple:true})).toBe('ok');expect(upgraded.pragma('foreign_key_check')).toEqual([]);upgraded.close();
  const snapshot=new Database(backup,{readonly:true});expect(snapshot.pragma('user_version',{simple:true})).toBe(15);expect(snapshot.prepare('SELECT title FROM work_orders').get()).toEqual({title:'Preserved'});snapshot.close();
 }finally{rmSync(dir,{recursive:true,force:true});}
});

it('upgrades a synthetic v16 request without inventing replay history',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'hizaki-v16-')),path=join(dir,'source.sqlite'),backup=join(dir,'backup.sqlite');
 try{
  const old=new Database(path);old.pragma('foreign_keys=ON');
  for(const file of ['001_workspace.sql','002_billing.sql','003_work_orders.sql','004_team.sql','005_repair_team_active.sql','006_customer_followups.sql','007_service_desks.sql','008_followup_queue.sql','009_mock_mail_links.sql','010_mock_mail_revisions.sql','011_requests_and_mock_mail_access.sql','012_revoke_inactive_mock_grants.sql','013_request_workflow.sql','014_mock_mail_request_links.sql','015_mock_send_as_grants.sql','016_work_order_revisions.sql'])old.exec(readFileSync(new URL(`../migrations/${file}`,import.meta.url),'utf8'));
  old.pragma('user_version=16');old.prepare('INSERT INTO organizations VALUES(?,?)').run('org','Synthetic');
  old.prepare('INSERT INTO service_requests(id,org_id,requester_name,requester_email,subject) VALUES(?,?,?,?,?)').run('request','org','Example','example@example.test','Existing');
  old.prepare('INSERT INTO request_workflow(org_id,request_id) VALUES(?,?)').run('org','request');await old.backup(backup);old.close();
  const upgraded=openWorkspace(path);expect(upgraded.pragma('user_version',{simple:true})).toBe(18);
  expect(upgraded.prepare('SELECT subject FROM service_requests').get()).toEqual({subject:'Existing'});
  expect(upgraded.prepare('SELECT COUNT(*) AS n FROM request_create_operations').get()).toEqual({n:0});
  expect(upgraded.pragma('integrity_check',{simple:true})).toBe('ok');expect(upgraded.pragma('foreign_key_check')).toEqual([]);upgraded.close();
  const saved=new Database(backup,{readonly:true});expect(saved.pragma('user_version',{simple:true})).toBe(16);expect(saved.prepare('SELECT subject FROM service_requests').get()).toEqual({subject:'Existing'});saved.close();
 }finally{rmSync(dir,{recursive:true,force:true});}
});

it('upgrades a synthetic v17 backup without changing user accounts or related records',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'hizaki-v17-')),path=join(dir,'source.sqlite'),backup=join(dir,'backup.sqlite');
 try{
  const old=new Database(path);old.pragma('foreign_keys=ON');
  for(const file of ['001_workspace.sql','002_billing.sql','003_work_orders.sql','004_team.sql','005_repair_team_active.sql','006_customer_followups.sql','007_service_desks.sql','008_followup_queue.sql','009_mock_mail_links.sql','010_mock_mail_revisions.sql','011_requests_and_mock_mail_access.sql','012_revoke_inactive_mock_grants.sql','013_request_workflow.sql','014_mock_mail_request_links.sql','015_mock_send_as_grants.sql','016_work_order_revisions.sql','017_request_idempotency.sql'])old.exec(readFileSync(new URL(`../migrations/${file}`,import.meta.url),'utf8'));
  old.pragma('user_version=17');old.prepare('INSERT INTO organizations VALUES(?,?)').run('org','Synthetic');
  old.prepare("INSERT INTO users(id,org_id,email,password_hash,role,access_role,is_active) VALUES(?,?,?,?,?,?,?)").run('viewer','org','viewer@example.test','synthetic','owner','viewer',1);
  old.prepare("INSERT INTO leads(id,org_id,name,email,status) VALUES(?,?,?,?,'new')").run('lead','org','Preserved','lead@example.test');
  old.prepare('INSERT INTO mock_mail_read_grants VALUES(?,?,?)').run('org','viewer','inbox');await old.backup(backup);old.close();
  const upgraded=openWorkspace(path);expect(upgraded.pragma('user_version',{simple:true})).toBe(18);
  expect(upgraded.prepare('SELECT email,is_active,session_version FROM users WHERE id=?').get('viewer')).toEqual({email:'viewer@example.test',is_active:1,session_version:'initial'});
  expect(upgraded.prepare('SELECT name FROM leads').get()).toEqual({name:'Preserved'});expect(upgraded.prepare('SELECT mailbox_id FROM mock_mail_read_grants').get()).toEqual({mailbox_id:'inbox'});
  expect(upgraded.pragma('foreign_key_check')).toEqual([]);expect(upgraded.pragma('integrity_check',{simple:true})).toBe('ok');upgraded.close();
  const snapshot=new Database(backup,{readonly:true});expect(snapshot.pragma('user_version',{simple:true})).toBe(17);expect(snapshot.prepare('SELECT email FROM users').get()).toEqual({email:'viewer@example.test'});snapshot.close();
 }finally{rmSync(dir,{recursive:true,force:true});}
});

it('rejects a newer synthetic database without changing its version or records', () => {
 const dir=mkdtempSync(join(tmpdir(),'hizaki-future-')), path=join(dir,'future.sqlite');
 try {
  const future=new Database(path); future.exec('CREATE TABLE sentinel(value TEXT); INSERT INTO sentinel VALUES (\'preserved\')'); future.pragma('user_version=19'); future.close();
  expect(() => openWorkspace(path)).toThrow('Unsupported database version');
  const check=new Database(path,{readonly:true});
  expect(check.pragma('user_version',{simple:true})).toBe(19);
  expect(check.prepare('SELECT value FROM sentinel').get()).toEqual({value:'preserved'}); check.close();
 } finally {rmSync(dir,{recursive:true,force:true});}
});

it('rolls back a failing synthetic migration and releases the database connection', () => {
 const dir=mkdtempSync(join(tmpdir(),'hizaki-migration-failure-')), path=join(dir,'broken.sqlite');
 try {
  const broken=new Database(path);
  broken.exec(readFileSync(new URL('../migrations/001_workspace.sql',import.meta.url),'utf8'));
  // A conflicting table makes migration 2 fail. This file contains fictional data only.
  broken.exec("CREATE TABLE invoices(sentinel TEXT); INSERT INTO invoices VALUES('preserved')");
  broken.pragma('user_version=1'); broken.close();
  const closeSpy=vi.spyOn(Database.prototype, 'close');
  try {
   expect(() => openWorkspace(path)).toThrow();
   expect(closeSpy).toHaveBeenCalledTimes(1);
  } finally {closeSpy.mockRestore();}
  const check=new Database(path);
  expect(check.pragma('user_version',{simple:true})).toBe(1);
  expect(check.prepare('SELECT sentinel FROM invoices').get()).toEqual({sentinel:'preserved'});
  expect(check.pragma('integrity_check',{simple:true})).toBe('ok');
  check.close();
 } finally {rmSync(dir,{recursive:true,force:true});}
});

it('requires an existing current synthetic schema without applying migrations', () => {
 const dir=mkdtempSync(join(tmpdir(),'hizaki-schema-gate-')), missing=join(dir,'missing.sqlite'), path=join(dir,'old.sqlite');
 try {
  expect(() => openWorkspace(missing,{requireCurrentSchema:true})).toThrow();
  expect(existsSync(missing)).toBe(false);
  const old=new Database(path);
  old.exec(readFileSync(new URL('../migrations/001_workspace.sql',import.meta.url),'utf8'));
  old.pragma('user_version=1');
  old.prepare('INSERT INTO organizations VALUES(?,?)').run('org','Synthetic workspace'); old.close();
  expect(() => openWorkspace(path,{requireCurrentSchema:true})).toThrow('Database migration required; startup refused');
  const unchanged=new Database(path,{readonly:true});
  expect(unchanged.pragma('user_version',{simple:true})).toBe(1);
  expect(unchanged.prepare('SELECT name FROM organizations').get()).toEqual({name:'Synthetic workspace'});
  expect(unchanged.prepare("SELECT name FROM sqlite_master WHERE name='invoices'").get()).toBeUndefined(); unchanged.close();
  // Explicit local migration of this throwaway file, then the gate accepts it.
  const migrated=openWorkspace(path); migrated.close();
  const current=openWorkspace(path,{requireCurrentSchema:true});
  expect(current.pragma('user_version',{simple:true})).toBe(18); current.close();
 } finally {rmSync(dir,{recursive:true,force:true});}
});

it('rehearses a SQLite-aware backup and separate restore with synthetic WAL writes', async () => {
 const dir=mkdtempSync(join(tmpdir(),'hizaki-wal-recovery-'));
 const source=join(dir,'source.sqlite'), backup=join(dir,'backup.sqlite'), restored=join(dir,'restored.sqlite');
 try {
  const db=openWorkspace(source);
  expect(db.pragma('journal_mode = WAL',{simple:true})).toBe('wal');
  db.prepare('INSERT INTO organizations VALUES(?,?)').run('org','Before snapshot');
  // Keep the source connection open so the committed write can remain in the WAL.
  expect(existsSync(`${source}-wal`)).toBe(true);
  await db.backup(backup);
  db.prepare('UPDATE organizations SET name=? WHERE id=?').run('After snapshot','org');
  const snapshot=new Database(backup,{readonly:true}); await snapshot.backup(restored); snapshot.close();
  const recovery=new Database(restored,{readonly:true});
  expect(recovery.prepare('SELECT name FROM organizations WHERE id=?').get('org')).toEqual({name:'Before snapshot'});
  expect(recovery.pragma('integrity_check',{simple:true})).toBe('ok');
  expect(recovery.pragma('foreign_key_check')).toEqual([]); recovery.close();
  expect(db.prepare('SELECT name FROM organizations WHERE id=?').get('org')).toEqual({name:'After snapshot'});
  db.close();
 } finally {rmSync(dir,{recursive:true,force:true});}
});
