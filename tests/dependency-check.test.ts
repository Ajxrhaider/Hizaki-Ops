/** Verify startup diagnostics without modifying the real installation. */
import { afterEach, describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkDependencies } from '../scripts/check-dependencies.mjs';
const roots: string[] = [];
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });
function fixture() {
 const root = mkdtempSync(join(tmpdir(), 'hizaki-deps-')); roots.push(root);
 const names = ['react-router-dom', 'express-session', 'concurrently', 'tsx', 'vite'];
 writeFileSync(join(root, 'package.json'), JSON.stringify({ dependencies: { 'react-router-dom': '^7.0.0', 'express-session': '^1.0.0' } }));
 writeFileSync(join(root, 'package-lock.json'), JSON.stringify({ packages: Object.fromEntries(names.map(name => [`node_modules/${name}`, { version: '1.0.0' }])) }));
 for (const name of names) { mkdirSync(join(root, 'node_modules', name), { recursive: true }); writeFileSync(join(root, 'node_modules', name, 'package.json'), JSON.stringify({ version: '1.0.0' })); }
 return root;
}
describe('dependency preflight', () => {
 it('accepts an installation matching the lockfile', () => { expect(checkDependencies(fixture())).toEqual({ ok: true, problems: [] }); });
 it('identifies missing and stale packages', () => { const root = fixture(); rmSync(join(root, 'node_modules', 'express-session'), { recursive: true }); writeFileSync(join(root, 'node_modules', 'react-router-dom', 'package.json'), JSON.stringify({ version: '0.0.1' })); const result = checkDependencies(root); expect(result.ok).toBe(false); expect(result.problems.join(' ')).toContain('express-session (not installed)'); expect(result.problems.join(' ')).toContain('react-router-dom (installed 0.0.1, expected 1.0.0)'); });
 it('reports missing project configuration', () => { const root = mkdtempSync(join(tmpdir(), 'hizaki-deps-')); roots.push(root); expect(checkDependencies(root).ok).toBe(false); });
});
