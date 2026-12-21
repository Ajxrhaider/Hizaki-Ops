/** Upgrade a synthetic v1 database in place without resetting existing records. */
import { it, expect } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { openWorkspace } from '../src/server/workspace.js';
it('migrates v1 to v4 while preserving existing workspaces', () => {
 const dir = mkdtempSync(join(tmpdir(),'hizaki-migrate-')); const path = join(dir,'test.sqlite');
 try {
  const original = new Database(path); original.exec(readFileSync(new URL('../migrations/001_workspace.sql', import.meta.url),'utf8')); original.pragma('user_version=1'); original.prepare('INSERT INTO organizations VALUES(?,?)').run('org','Existing workspace'); original.prepare("INSERT INTO users VALUES(?,?,?,?,?)").run('user','org','owner@example.test','synthetic-hash','owner'); original.close();
  const upgraded = openWorkspace(path); expect(upgraded.pragma('user_version',{simple:true})).toBe(4); expect(upgraded.prepare('SELECT name FROM organizations WHERE id=?').get('org')).toEqual({name:'Existing workspace'}); expect(upgraded.prepare('SELECT access_role FROM users WHERE id=?').get('user')).toEqual({access_role:'owner'}); expect(upgraded.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='payments'").get()).toEqual({name:'payments'}); upgraded.close();
 } finally { rmSync(dir,{recursive:true,force:true}); }
});
