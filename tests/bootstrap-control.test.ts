/** Synthetic test of the optional public owner-signup disable switch. */
import { expect, it } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/server/app.js';
import { openWorkspace } from '../src/server/workspace.js';

it('disables public owner signup without blocking existing owners from signing in', async () => {
 const db=openWorkspace(':memory:');
 try {
  const app=createApp({db,secret:'synthetic-test-only-secret-with-sufficient-length'},{allowOwnerSignup:false});
  const agent=request.agent(app);
  const csrf=(await agent.get('/api/workspace/csrf')).body.csrf as string;
  const blocked=await agent.post('/api/workspace/auth/signup').set('x-csrf-token',csrf).send({email:'synthetic@example.test',password:'synthetic-password-123'});
  expect(blocked.status).toBe(403);
  expect(db.prepare('SELECT COUNT(*) AS count FROM users').get()).toEqual({count:0});
  expect(db.prepare('SELECT COUNT(*) AS count FROM organizations').get()).toEqual({count:0});
  expect(db.prepare('SELECT COUNT(*) AS count FROM audit_events').get()).toEqual({count:0});
  // Simulate separate operator provisioning without introducing a real bootstrap command.
  db.prepare('INSERT INTO organizations VALUES(?,?)').run('org','Synthetic');
  const hash=await bcrypt.hash('synthetic-password-123',12);
  db.prepare("INSERT INTO users(id,org_id,email,password_hash,role) VALUES(?,?,?,?,'owner')").run('owner','org','synthetic@example.test',hash);
  const login=await agent.post('/api/workspace/auth/login').set('x-csrf-token',csrf).send({email:'synthetic@example.test',password:'synthetic-password-123'});
  expect(login.status).toBe(200);
  expect((await agent.get('/api/workspace/me')).body.role).toBe('owner');
  const retry=request.agent(app);const retryCsrf=(await retry.get('/api/workspace/csrf')).body.csrf as string;
  expect((await retry.post('/api/workspace/auth/signup').set('x-csrf-token',retryCsrf).send({email:'other@example.test',password:'synthetic-password-123'})).status).toBe(403);
 } finally {db.close();}
});
