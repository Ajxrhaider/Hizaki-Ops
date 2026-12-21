/** Check local direct packages against the lockfile; never change user files. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const project = fileURLToPath(new URL('../', import.meta.url));
export function checkDependencies(root = project) {
  let manifest, lock;
  try {
    manifest = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
    lock = JSON.parse(readFileSync(resolve(root, 'package-lock.json'), 'utf8'));
  } catch {
    return { ok: false, problems: ['Could not read package.json or package-lock.json.'] };
  }
  // Only packages used by the local app and its development servers are required here.
  const packages = [...Object.keys(manifest.dependencies ?? {}), 'concurrently', 'tsx', 'vite'];
  const problems = [];
  for (const name of packages) {
    const path = `node_modules/${name}`;
    const expected = lock.packages?.[path]?.version;
    try {
      const installed = JSON.parse(readFileSync(resolve(root, path, 'package.json'), 'utf8')).version;
      if (!expected || installed !== expected) problems.push(`${name} (installed ${installed ?? 'unknown'}, expected ${expected ?? 'missing from lockfile'})`);
    } catch { problems.push(`${name} (not installed)`); }
  }
  return { ok: problems.length === 0, problems };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = checkDependencies();
  if (!result.ok) {
    console.error('\nHizaki Ops dependencies are missing or out of date:\n  ' + result.problems.join('\n  '));
    console.error('\nStop the dev server, then run: npm ci\nThis replaces node_modules only; it does not delete the database or your project files.\n');
    process.exitCode = 1;
  }
}
