/** Invitation issuance checks with synthetic accounts and an in-memory workspace. */
import { expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/server/app.js';
import { openWorkspace } from '../src/server/workspace.js';

it('permits one active invitation per workspace and allows replacement after revocation or expiry', async () => {
 const db=openWorkspace(':memory:');
 try {
  const app=createApp({db,secret:'synthetic-test-only-secret-with-sufficient-length'});
  const owner=request.agent(app), csrf=(await owner.get('/api/workspace/csrf')).body.csrf;
  const signup=await owner.post('/api/workspace/auth/signup').set('x-csrf-token',csrf).send({email:'owner@example.test',password:'synthetic-password-123'});
  const token=signup.body.csrf;
  const results=await Promise.all(['viewer@example.test','VIEWER@example.test'].map(email=>owner.post('/api/workspace/team/invites').set('x-csrf-token',token).send({email})));
  expect(results.map(r=>r.status).sort()).toEqual([201,409]);
  expect(db.prepare('SELECT COUNT(*) AS n FROM team_invites').get()).toEqual({n:1});
  expect(db.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE action='team.invitation_created'").get()).toEqual({n:1});
  // A different synthetic workspace retains independent invitation scope.
  const hash=(db.prepare('SELECT password_hash FROM users WHERE email=?').get('owner@example.test') as {password_hash:string}).password_hash;
  db.prepare('INSERT INTO organizations VALUES(?,?)').run('other-org','Other synthetic workspace');
  db.prepare("INSERT INTO users(id,org_id,email,password_hash,role) VALUES(?,?,?,?,'owner')").run('other-owner','other-org','other@example.test',hash);
  const other=request.agent(app), otherCsrf=(await other.get('/api/workspace/csrf')).body.csrf;
  const login=await other.post('/api/workspace/auth/login').set('x-csrf-token',otherCsrf).send({email:'other@example.test',password:'synthetic-password-123'});
  expect(login.status).toBe(200);
  expect((await other.post('/api/workspace/team/invites').set('x-csrf-token',login.body.csrf).send({email:'viewer@example.test'})).status).toBe(201);

  const listing=await owner.get('/api/workspace/team');
  expect(listing.body.invites).toHaveLength(1);
  const invite=listing.body.invites[0].id as string;
  expect((await owner.post(`/api/workspace/team/invites/${invite}/revoke`).set('x-csrf-token',token)).status).toBe(204);
  expect((await owner.post('/api/workspace/team/invites').set('x-csrf-token',token).send({email:'viewer@example.test'})).status).toBe(201);
  db.prepare('UPDATE team_invites SET expires_at=? WHERE used_at IS NULL').run(Date.now()-1000);
  expect((await owner.post('/api/workspace/team/invites').set('x-csrf-token',token).send({email:'viewer@example.test'})).status).toBe(201);
 } finally {db.close();}
});

it('rolls back invitation creation when the synthetic audit write fails', async () => {
 const db=openWorkspace(':memory:');
 try {
  const app=createApp({db,secret:'synthetic-test-only-secret-with-sufficient-length'});
  const owner=request.agent(app), csrf=(await owner.get('/api/workspace/csrf')).body.csrf;
  const signup=await owner.post('/api/workspace/auth/signup').set('x-csrf-token',csrf).send({email:'owner@example.test',password:'synthetic-password-123'});
  db.exec("CREATE TRIGGER fail_invite_audit BEFORE INSERT ON audit_events WHEN NEW.action='team.invitation_created' BEGIN SELECT RAISE(ABORT, 'synthetic failure'); END");
  const result=await owner.post('/api/workspace/team/invites').set('x-csrf-token',signup.body.csrf).send({email:'viewer@example.test'});
  expect(result.status).toBe(500);expect(result.body).toEqual({error:'Request failed.'});
  expect(db.prepare('SELECT COUNT(*) AS n FROM team_invites').get()).toEqual({n:0});
  expect(db.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE action='team.invitation_created'").get()).toEqual({n:0});
 } finally {db.close();}
});
