/** Read-only artifact check. This does not start a server or open a disk database. */
import { readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const project = fileURLToPath(new URL('../', import.meta.url));
function file(path) { try { return statSync(path).isFile(); } catch { return false; } }

export function checkBuildOutput(root = project) {
  const problems = [];
  const server = join(root, 'dist/server/index.js');
  const workspace = join(root, 'dist/server/workspace.js');
  const html = join(root, 'dist/client/index.html');
  if (!file(server)) problems.push('Compiled server entry is missing.');
  if (!file(workspace)) problems.push('Compiled workspace entry is missing.');
  if (!file(html)) problems.push('Built client index is missing.');
  if (file(html)) {
    const body = readFileSync(html, 'utf8');
    const assets = [...body.matchAll(/(?:src|href)="(\/assets\/[^"?#]+)"/g)].map(match => match[1]);
    if (!assets.some(name => name.endsWith('.js'))) problems.push('Built client has no JavaScript asset.');
    for (const asset of assets) {
      if (!/^\/assets\/[A-Za-z0-9._-]+$/.test(asset) || !file(join(root, 'dist/client', asset.slice(1)))) problems.push('A referenced client asset is missing or invalid.');
    }
  }
  if (file(workspace)) {
    const code = readFileSync(workspace, 'utf8');
    const manifest = code.match(/const migrations\s*=\s*\[([^\]]+)\]/);
    const migrations = manifest ? [...manifest[1].matchAll(/['"](\d{3}_[A-Za-z0-9_]+\.sql)['"]/g)].map(match => match[1]) : [];
    if (!migrations.length) problems.push('Could not identify the compiled migration manifest.');
    for (const [index, name] of migrations.entries()) {
      if (name.slice(0,3) !== String(index + 1).padStart(3,'0') || !file(join(root,'migrations',name))) problems.push('A required ordered SQLite migration is missing.');
    }
  }
  return {ok:problems.length === 0, problems};
}

/** Native compatibility check creates only a transient in-memory SQLite database. */
export function checkNativeSqlite(root = project) {
  let db;
  try {
    const require = createRequire(join(root,'package.json'));
    const Database = require('better-sqlite3');
    db = new Database(':memory:');
    return db.prepare('SELECT 1 AS ok').get().ok === 1;
  } catch { return false; }
  finally { db?.close(); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = checkBuildOutput();
  const nativeOk = checkNativeSqlite();
  if (!result.ok || !nativeOk) {
    for (const message of result.problems) console.error(message);
    if (!nativeOk) console.error('SQLite native module could not run an in-memory check.');
    console.error('Artifact checks failed. No server was started and no disk database was opened.');
    process.exitCode = 1;
  } else {
    console.log('Build artifacts and in-memory SQLite check passed. This does not certify hosting or production readiness.');
  }
}
