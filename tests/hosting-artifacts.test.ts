/** Local synthetic checks: no existing workspace database is opened. */
import { it, expect } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
// @ts-expect-error JavaScript utility is also directly executable by Node.
import { checkBuildOutput, checkNativeSqlite } from '../scripts/check-build-output.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
it('detects missing build assets and migration files without opening a database',()=>{
 const dir=mkdtempSync(join(tmpdir(),'hizaki-artifacts-'));
 try {
  const put=(name:string,data:string)=>{const path=join(dir,name);mkdirSync(dirname(path),{recursive:true});writeFileSync(path,data);};
  expect(checkBuildOutput(dir).ok).toBe(false);
  put('dist/server/index.js','');put('dist/server/workspace.js',"const migrations = ['001_first.sql', '002_second.sql'];");
  put('dist/client/index.html','<script src="/assets/app.js"></script>');put('dist/client/assets/app.js','');put('migrations/001_first.sql','');
  expect(checkBuildOutput(dir).ok).toBe(false);put('migrations/002_second.sql','');expect(checkBuildOutput(dir).ok).toBe(true);
  put('dist/client/index.html','<script src="/assets/../../private.js"></script>');expect(checkBuildOutput(dir).ok).toBe(false);
 } finally {rmSync(dir,{recursive:true,force:true});}
});
it('checks the native SQLite dependency in memory only',()=>{expect(checkNativeSqlite(root)).toBe(true);});
it('refuses production mode before creating or migrating a database',()=>{
 const dir=mkdtempSync(join(tmpdir(),'hizaki-production-guard-'));const target=join(dir,'not-created.sqlite');
 try {
  const result=spawnSync(process.execPath,['--import','tsx','src/server/index.ts'],{cwd:root,env:{PATH:process.env.PATH??'',NODE_ENV:'production',DATABASE_FILE:target},encoding:'utf8',timeout:15000});
  expect(result.status).not.toBe(0);expect(result.stderr).toContain('not production-ready');expect(existsSync(target)).toBe(false);
 } finally {rmSync(dir,{recursive:true,force:true});}
});
