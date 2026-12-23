/** Upgrade a synthetic v1 database in place without resetting existing records. */
import { it, expect } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { openWorkspace } from '../src/server/workspace.js';
it('migrates v1 to v7 while preserving existing workspaces', () => {
 const dir = mkdtempSync(join(tmpdir(),'hizaki-migrate-')); const path = join(dir,'test.sqlite');
 try {
  const original = new Database(path); original.exec(readFileSync(new URL('../migrations/001_workspace.sql', import.meta.url),'utf8')); original.pragma('user_version=1'); original.prepare('INSERT INTO organizations VALUES(?,?)').run('org','Existing workspace'); original.prepare("INSERT INTO users VALUES(?,?,?,?,?)").run('user','org','owner@example.test','synthetic-hash','owner'); original.close();
  const upgraded = openWorkspace(path); expect(upgraded.pragma('user_version',{simple:true})).toBe(7); expect(upgraded.prepare('SELECT name FROM organizations WHERE id=?').get('org')).toEqual({name:'Existing workspace'}); expect(upgraded.prepare('SELECT access_role FROM users WHERE id=?').get('user')).toEqual({access_role:'owner'}); expect(upgraded.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='payments'").get()).toEqual({name:'payments'}); upgraded.close();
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
  const upgraded=openWorkspace(path);expect(upgraded.pragma('user_version',{simple:true})).toBe(7);
  expect(upgraded.prepare('SELECT email,access_role,is_active FROM users WHERE id=?').get('user')).toEqual({email:'owner@example.test',access_role:'owner',is_active:1});
  upgraded.close();
 } finally {rmSync(dir,{recursive:true,force:true});}
});
