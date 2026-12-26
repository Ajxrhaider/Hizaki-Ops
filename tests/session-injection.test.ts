/** Synthetic session integration tests. MemoryStore here is not a durable store. */
import { expect, it } from 'vitest';
import session from 'express-session';
import request from 'supertest';
import { createApp } from '../src/server/app.js';
import { openWorkspace } from '../src/server/workspace.js';

it('honors secure cookies and a shared injected store across app instances and logout', async () => {
 const db=openWorkspace(':memory:');
 const store=new session.MemoryStore();
 const workspace={db,secret:'synthetic-test-only-secret-with-sufficient-length'};
 const options={sessionConfig:{store,secureCookie:true as const}};
 try {
  const app=createApp(workspace,options);
  // Untrusted forwarded headers alone cannot make an HTTP request secure.
  const untrusted=await request(app).get('/api/workspace/csrf').set('X-Forwarded-Proto','https');
  expect(untrusted.headers['set-cookie']).toBeUndefined();
  // This is a synthetic proxy boundary; production topology is not yet verified.
  app.set('trust proxy','loopback');
  const agent=request.agent(app);
  const first=await agent.get('/api/workspace/csrf').set('X-Forwarded-Proto','https');
  const initialCookie=first.headers['set-cookie'] as unknown as string[];
  expect(initialCookie[0]).toMatch(/; Secure/i);
  expect(initialCookie[0]).toMatch(/; HttpOnly/i);
  expect(initialCookie[0]).toMatch(/; SameSite=Lax/i);
  // Supertest uses an HTTP socket, so explicitly forward the cookie as a proxy would.
  const signup=await request(app).post('/api/workspace/auth/signup').set('X-Forwarded-Proto','https').set('Cookie',initialCookie[0]!.split(';')[0]!).set('x-csrf-token',first.body.csrf).send({email:'owner@example.test',password:'synthetic-password-123'});
  expect(signup.status).toBe(201);
  const authenticatedCookie=(signup.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!;
  const second=createApp(workspace,options);second.set('trust proxy','loopback');
  const me=await request(second).get('/api/workspace/me').set('X-Forwarded-Proto','https').set('Cookie',authenticatedCookie);
  expect(me.status).toBe(200);expect(me.body.role).toBe('owner');
  const logout=await request(second).post('/api/workspace/auth/logout').set('X-Forwarded-Proto','https').set('Cookie',authenticatedCookie).set('x-csrf-token',signup.body.csrf);
  expect(logout.status).toBe(204);
  expect((logout.headers['set-cookie'] as unknown as string[])[0]).toMatch(/; Secure/i);
  const after=await request(app).get('/api/workspace/me').set('X-Forwarded-Proto','https').set('Cookie',authenticatedCookie);
  expect(after.status).toBe(401);
 } finally {db.close();}
});
