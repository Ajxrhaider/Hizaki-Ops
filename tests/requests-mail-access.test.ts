import { it, expect } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { openWorkspace } from '../src/server/workspace.js';
import { createApp } from '../src/server/app.js';
it('isolates requests and enforces independently revocable synthetic mailbox grants',async()=>{
 const db=openWorkspace(':memory:'); const app=createApp({db,secret:'synthetic-only-test-secret-long-enough'});
 try {
  const a=request.agent(app), t=(await a.get('/api/workspace/csrf')).body.csrf;
  const signup=await a.post('/api/workspace/auth/signup').set('x-csrf-token',t).send({email:'owner@example.test',password:'synthetic-password-123'}); const csrf=signup.body.csrf;
  const inv=await a.post('/api/workspace/team/invites').set('x-csrf-token',csrf).send({email:'viewer@example.test'});
  const v=request.agent(app), vt=(await v.get('/api/workspace/csrf')).body.csrf;
  const join=await v.post('/api/workspace/auth/accept-invite').set('x-csrf-token',vt).send({email:'viewer@example.test',password:'synthetic-password-123',token:inv.body.token}); const vc=join.body.csrf;
  const owner=db.prepare('SELECT org_id,password_hash FROM users WHERE email=?').get('owner@example.test') as {org_id:string;password_hash:string};
  const viewer=db.prepare('SELECT id FROM users WHERE email=?').get('viewer@example.test') as {id:string};
  const other=randomUUID(),otherUser=randomUUID(); db.prepare('INSERT INTO organizations VALUES(?,?)').run(other,'Other');db.prepare("INSERT INTO users(id,org_id,email,password_hash,role,access_role) VALUES(?,?,?,?,'owner','viewer')").run(otherUser,other,'foreign@example.test',owner.password_hash);
  db.prepare("INSERT INTO leads(id,org_id,name,email,status) VALUES(?,?,?,?,'new')").run(randomUUID(),owner.org_id,'Existing lead','lead@example.test');
  const payload={requesterName:'Example Person',requesterEmail:'EXAMPLE@example.test',subject:'Example project'};
  expect((await request(app).get('/api/workspace/requests')).status).toBe(401);
  expect((await a.post('/api/workspace/requests').set('x-csrf-token',csrf).send({...payload,extra:true})).status).toBe(400);
  expect((await v.post('/api/workspace/requests').set('x-csrf-token',vc).send(payload)).status).toBe(403);
  expect((await a.post('/api/workspace/requests').send(payload)).status).toBe(403);
  expect((await a.post('/api/workspace/requests').set('x-csrf-token',csrf).send(payload)).status).toBe(201);
  expect((await v.get('/api/workspace/requests')).body).toMatchObject([{requester_name:'Example Person',requester_email:'example@example.test'}]);
  expect(db.prepare('SELECT count(*) AS n FROM leads').get()).toEqual({n:1});
  const b=request.agent(app), bt=(await b.get('/api/workspace/csrf')).body.csrf;await b.post('/api/workspace/auth/login').set('x-csrf-token',bt).send({email:'foreign@example.test',password:'synthetic-password-123'});
  expect((await b.get('/api/workspace/requests')).body).toEqual([]);
  const grant={userId:viewer.id,mailboxId:'inbox',allow:true};
  expect((await v.get('/api/workspace/mock-mail/boxes/inbox')).status).toBe(403);
  expect((await a.post('/api/workspace/mock-mail/grants').send(grant)).status).toBe(403);
  expect((await v.post('/api/workspace/mock-mail/grants').set('x-csrf-token',vc).send(grant)).status).toBe(403);
  expect((await a.post('/api/workspace/mock-mail/grants').set('x-csrf-token',csrf).send({...grant,userId:otherUser})).status).toBe(404);
  expect((await a.post('/api/workspace/mock-mail/grants').set('x-csrf-token',csrf).send(grant)).status).toBe(204);
  expect((await v.get('/api/workspace/mock-mail/boxes/inbox')).status).toBe(200);
  expect((await v.get('/api/workspace/mock-mail/boxes/studio')).status).toBe(403);
  expect((await v.get('/api/workspace/mock-mail')).status).toBe(403);
  expect((await v.post('/api/workspace/mock-mail/mock-repair/link').set('x-csrf-token',vc).send({workOrderId:null,expectedRevision:0})).status).toBe(403);
  expect((await a.post('/api/workspace/mock-mail/grants').set('x-csrf-token',csrf).send({...grant,allow:false})).status).toBe(204);
  expect((await v.get('/api/workspace/mock-mail/boxes/inbox')).status).toBe(403);
  expect(db.prepare("SELECT action FROM audit_events WHERE action IN ('request.created','mock_mail.read_granted','mock_mail.read_revoked') ORDER BY rowid").all()).toEqual([{action:'request.created'},{action:'mock_mail.read_granted'},{action:'mock_mail.read_revoked'}]);
  // Deactivation revokes all grants atomically. A later reactivation never restores them.
  for(const mailboxId of ['inbox','studio']) expect((await a.post('/api/workspace/mock-mail/grants').set('x-csrf-token',csrf).send({...grant,mailboxId,allow:true})).status).toBe(204);
  expect((await a.post(`/api/workspace/team/members/${viewer.id}/deactivate`).set('x-csrf-token',csrf)).status).toBe(204);
  expect((await v.get('/api/workspace/mock-mail/boxes/inbox')).status).toBe(401);
  expect(db.prepare('SELECT count(*) AS n FROM mock_mail_read_grants WHERE user_id=?').get(viewer.id)).toEqual({n:0});
  db.prepare('UPDATE users SET is_active=1 WHERE id=?').run(viewer.id); // synthetic simulation of a future activation workflow
  expect((await v.get('/api/workspace/mock-mail/boxes/inbox')).status).toBe(403);
  expect((await v.get('/api/workspace/mock-mail/boxes/studio')).status).toBe(403);
  expect(db.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE action='mock_mail.read_revoked'").get()).toEqual({n:3});
 }finally{db.close();}
});
