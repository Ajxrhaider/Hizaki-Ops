/** Exercise an isolated synthetic build directory, not the actual workspace data. */
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import request from 'supertest';
import { expect, it } from 'vitest';
import { frontendRouter } from '../src/server/frontend.js';

it('serves only synthetic assets and known HTML routes, never the API or private paths', async () => {
 const root=mkdtempSync(join(tmpdir(),'hizaki-frontend-'));
 try {
  mkdirSync(join(root,'assets'));
  writeFileSync(join(root,'index.html'),'<html>synthetic app</html>');
  writeFileSync(join(root,'assets','app.js'),'synthetic asset');
  writeFileSync(join(root,'assets','.secret'),'synthetic secret');
  writeFileSync(join(root,'.env'),'synthetic secret');
  writeFileSync(join(root,'workspace.sqlite'),'synthetic private file');
  const app=express();app.use(frontendRouter(root));
  for (const path of ['/','/requests','/workstreams/technical','/billing']) {
   const res=await request(app).get(path).set('Accept','text/html');
   expect(res.status).toBe(200);expect(res.text).toContain('synthetic app');expect(res.headers['cache-control']).toBe('no-store');
  }
  const asset=await request(app).get('/assets/app.js');expect(asset.status).toBe(200);expect(asset.text).toBe('synthetic asset');
  for (const path of ['/api/unknown','/assets/missing.js','/assets/.secret','/.env','/workspace.sqlite','/unknown','/assets/%2e%2e/.env']) {
   const res=await request(app).get(path).set('Accept','text/html');
   expect(res.status).toBe(404);expect(res.text).not.toContain('synthetic secret');expect(res.text).not.toContain('synthetic app');
  }
  expect((await request(app).get('/requests').set('Accept','application/json')).status).toBe(404);
  expect((await request(app).post('/requests')).status).toBe(404);
 } finally {rmSync(root,{recursive:true,force:true});}
});

it('rejects relative paths and a symlinked index', () => {
 const root=mkdtempSync(join(tmpdir(),'hizaki-index-'));
 try {
  expect(()=>frontendRouter('dist/client')).toThrow('absolute');
  writeFileSync(join(root,'target.html'),'synthetic');
  symlinkSync(join(root,'target.html'),join(root,'index.html'));
  expect(()=>frontendRouter(root)).toThrow('Frontend index is invalid');
 } finally {rmSync(root,{recursive:true,force:true});}
});

it('rejects symbolic links in the synthetic asset tree before serving', () => {
 const root=mkdtempSync(join(tmpdir(),'hizaki-assets-link-'));
 try {
  mkdirSync(join(root,'assets'));writeFileSync(join(root,'index.html'),'synthetic app');
  writeFileSync(join(root,'private.txt'),'synthetic private data');
  symlinkSync(join(root,'private.txt'),join(root,'assets','leak.txt'));
  expect(()=>frontendRouter(root)).toThrow('symbolic link');
 } finally {rmSync(root,{recursive:true,force:true});}
});
