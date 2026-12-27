/** Frontend routing building block; not wired into the local or a hosted entrypoint. */
import { Router, static as serveStatic } from 'express';
import { lstatSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';

// Fail closed on links or unusual file types inside the published asset tree.
// The caller must prevent changes after validation; this scan is not a sandbox.
function validateAssets(path: string): void {
  const info = lstatSync(path);
  if (info.isSymbolicLink()) throw new Error('Frontend assets contain a symbolic link');
  if (info.isDirectory()) {
    for (const name of readdirSync(path)) validateAssets(join(path, name));
  } else if (!info.isFile()) {
    throw new Error('Frontend assets contain an unsupported file type');
  }
}

// This directory must be a trusted, immutable build artifact, never a public upload
// directory or a parent containing source files, databases, secrets or backups.
export function frontendRouter(buildDirectory: string): Router {
  if (!isAbsolute(buildDirectory)) throw new Error('Frontend build directory must be absolute');
  const root = realpathSync(buildDirectory);
  if (!statSync(root).isDirectory()) throw new Error('Frontend build directory is invalid');
  const index = join(root, 'index.html');
  if (realpathSync(index) !== index || !statSync(index).isFile()) throw new Error('Frontend index is invalid');
  const assets = join(root, 'assets');
  if (!statSync(assets).isDirectory()) throw new Error('Frontend assets directory is invalid');
  validateAssets(assets);
  const router = Router();
  // Only the build's assets directory is published, never the release root.
  router.use('/assets', serveStatic(assets, { dotfiles: 'deny', index: false, redirect: false, fallthrough: true }));
  router.use('/assets', (_req, res) => res.status(404).type('text/plain').send('Not found.'));
  // Explicit routes prevent API, secret-file and missing-asset requests from
  // receiving a misleading 200 HTML fallback. Browser routes must be kept in sync.
  const pages = ['/', '/requests', '/leads', '/customers', '/followups', '/engagements', '/tickets', '/workstreams', '/workstreams/:category', '/technical-bench', '/creative-studio', '/mock-access', '/mock-inbox', '/team', '/billing', '/estimate'];
  router.get(pages, (req, res, next) => {
    if (!req.accepts('html')) return next();
    res.set('Cache-Control', 'no-store');
    res.sendFile(index, error => { if (error) next(error); });
  });
  return router;
}
