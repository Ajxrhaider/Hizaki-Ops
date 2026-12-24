/** Synthetic mailbox access, tenant boundaries, link conflicts and audit regression tests. */
import { it, expect } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { openWorkspace } from '../src/server/workspace.js';
import { createApp } from '../src/server/app.js';
it('restricts synthetic mail to owners and isolates audited links',async()=>{
 const db=openWorkspace(':memory:'); const app=createApp({db,secret:'synthetic-test-only-secret-with-sufficient-length'});
 try{
  const a=request.agent(app), token=(await a.get('/api/workspace/csrf')).body.csrf;
  const owner=await a.post('/api/workspace/auth/signup').set('x-csrf-token',token).send({email:'owner@example.test',password:'synthetic-password-123'});const csrf=owner.body.csrf;
  const invite=await a.post('/api/workspace/team/invites').set('x-csrf-token',csrf).send({email:'viewer@example.test'});
  const viewer=request.agent(app),vtoken=(await viewer.get('/api/workspace/csrf')).body.csrf;
  const joined=await viewer.post('/api/workspace/auth/accept-invite').set('x-csrf-token',vtoken).send({email:'viewer@example.test',password:'synthetic-password-123',token:invite.body.token});
  expect((await request(app).get('/api/workspace/mock-mail')).status).toBe(401);
  expect((await viewer.get('/api/workspace/mock-mail')).status).toBe(403);
  expect((await viewer.post('/api/workspace/mock-mail/mock-repair/link').set('x-csrf-token',joined.body.csrf).send({workOrderId:null,expectedRevision:0})).status).toBe(403);
  const org=(db.prepare('SELECT org_id FROM users WHERE email=?').get('owner@example.test') as {org_id:string}).org_id;
  const other=randomUUID(), customer=randomUUID(), engagement=randomUUID(), order=randomUUID(), foreignCustomer=randomUUID(), foreignEngagement=randomUUID(),foreignOrder=randomUUID();
  db.prepare('INSERT INTO organizations VALUES(?,?)').run(other,'Other');
  const makeOrder=(o:string,c:string,e:string,w:string)=>{db.prepare('INSERT INTO customers(id,org_id,name,email) VALUES(?,?,?,?)').run(c,o,'Example','example@example.test');db.prepare("INSERT INTO engagements(id,org_id,customer_id,title,status) VALUES(?,?,?,?,'active')").run(e,o,c,'Example engagement');db.prepare("INSERT INTO work_orders(id,org_id,engagement_id,category,title,status) VALUES(?,?,?,'technical',?,'queued')").run(w,o,e,'Example order');};
  makeOrder(org,customer,engagement,order);makeOrder(other,foreignCustomer,foreignEngagement,foreignOrder);
  const path='/api/workspace/mock-mail/mock-repair/link';
  expect((await a.post(path).send({workOrderId:order,expectedRevision:0})).status).toBe(403);
  expect((await a.post(path).set('x-csrf-token',csrf).send({workOrderId:foreignOrder,expectedRevision:0})).status).toBe(404);
  expect((await a.post('/api/workspace/mock-mail/unknown/link').set('x-csrf-token',csrf).send({workOrderId:order,expectedRevision:0})).status).toBe(404);
  expect((await a.post(path).set('x-csrf-token',csrf).send({workOrderId:'bad',expectedRevision:0})).status).toBe(400);
  expect((await a.post(path).set('x-csrf-token',csrf).send({workOrderId:order,expectedRevision:0})).status).toBe(204);
  const inbox=await a.get('/api/workspace/mock-mail'); expect(inbox.body.messages[0].workOrderId).toBe(order);expect(inbox.body.workOrders).toHaveLength(1);
  // Another organization sees the same fictional fixtures but never the first organization's link.
  const hash=(db.prepare('SELECT password_hash FROM users WHERE email=?').get('owner@example.test') as {password_hash:string}).password_hash;
  db.prepare("INSERT INTO users(id,org_id,email,password_hash,role) VALUES(?,?,?,?,'owner')").run(randomUUID(),other,'other@example.test',hash);
  const b=request.agent(app), btoken=(await b.get('/api/workspace/csrf')).body.csrf;
  const login=await b.post('/api/workspace/auth/login').set('x-csrf-token',btoken).send({email:'other@example.test',password:'synthetic-password-123'}); expect(login.status).toBe(200);
  const otherInbox=await b.get('/api/workspace/mock-mail');expect(otherInbox.body.messages[0].workOrderId).toBeNull();expect(otherInbox.body.workOrders).toMatchObject([{id:foreignOrder}]);
  expect((await b.post(path).set('x-csrf-token',login.body.csrf).send({workOrderId:order,expectedRevision:0})).status).toBe(404);

  expect((await a.post(path).set('x-csrf-token',csrf).send({workOrderId:null,expectedRevision:0})).status).toBe(409);
  expect((await a.post(path).set('x-csrf-token',csrf).send({workOrderId:null,expectedRevision:1})).status).toBe(204);
  expect((await a.get('/api/workspace/mock-mail')).body.messages[0]).toMatchObject({workOrderId:null,revision:2});
  // The target returned to null, but a stale request from revision zero still fails.
  expect((await a.post(path).set('x-csrf-token',csrf).send({workOrderId:order,expectedRevision:0})).status).toBe(409);
  expect((await a.post(path).set('x-csrf-token',csrf).send({workOrderId:order,expectedRevision:2})).status).toBe(204);
  expect((await a.post(path).set('x-csrf-token',csrf).send({workOrderId:null,expectedRevision:1})).status).toBe(409);
  expect((await a.get('/api/workspace/mock-mail')).body.messages[0]).toMatchObject({workOrderId:order,revision:3});
  expect(db.prepare("SELECT action FROM audit_events WHERE action LIKE 'mock_mail.%' ORDER BY rowid").all()).toEqual([{action:'mock_mail.linked'},{action:'mock_mail.unlinked'},{action:'mock_mail.linked'}]);
 }finally{db.close();}
});

it('links synthetic messages to requests explicitly with tenant isolation and ABA conflict protection',async()=>{
 const db=openWorkspace(':memory:');const app=createApp({db,secret:'synthetic-test-only-secret-with-sufficient-length'});
 try{
  const a=request.agent(app), token=(await a.get('/api/workspace/csrf')).body.csrf;
  const owner=await a.post('/api/workspace/auth/signup').set('x-csrf-token',token).send({email:'owner@example.test',password:'synthetic-password-123'});const csrf=owner.body.csrf;
  const created=await a.post('/api/workspace/requests').set('x-csrf-token',csrf).send({requesterName:'Example',requesterEmail:'example@example.test',subject:'Synthetic request',requestKey:randomUUID()});const requestId=created.body.id;
  const other=randomUUID(),foreignId=randomUUID();db.prepare('INSERT INTO organizations VALUES(?,?)').run(other,'Foreign');db.prepare('INSERT INTO service_requests(id,org_id,requester_name,requester_email,subject) VALUES(?,?,?,?,?)').run(foreignId,other,'Other','other@example.test','Foreign request');
  const path='/api/workspace/mock-mail/mock-repair/request-link';
  const invite=await a.post('/api/workspace/team/invites').set('x-csrf-token',csrf).send({email:'viewer@example.test'});const viewer=request.agent(app),vt=(await viewer.get('/api/workspace/csrf')).body.csrf;const joined=await viewer.post('/api/workspace/auth/accept-invite').set('x-csrf-token',vt).send({email:'viewer@example.test',password:'synthetic-password-123',token:invite.body.token});
  expect((await viewer.post(path).set('x-csrf-token',joined.body.csrf).send({requestId,expectedRevision:0})).status).toBe(403);
  expect((await request(app).post(path).send({requestId,expectedRevision:0})).status).toBe(403);
  expect((await a.post(path).send({requestId,expectedRevision:0})).status).toBe(403);
  expect((await a.post(path).set('x-csrf-token',csrf).send({requestId:foreignId,expectedRevision:0})).status).toBe(404);
  expect((await a.post(path).set('x-csrf-token',csrf).send({requestId:'bad',expectedRevision:0})).status).toBe(400);
  expect((await a.post('/api/workspace/mock-mail/unknown/request-link').set('x-csrf-token',csrf).send({requestId,expectedRevision:0})).status).toBe(404);
  expect((await a.post(path).set('x-csrf-token',csrf).send({requestId,expectedRevision:0})).status).toBe(204);
  expect((await a.get('/api/workspace/mock-mail')).body.messages[0]).toMatchObject({requestId,requestRevision:1});
  expect((await a.post(path).set('x-csrf-token',csrf).send({requestId:null,expectedRevision:1})).status).toBe(204);
  expect((await a.post(path).set('x-csrf-token',csrf).send({requestId,expectedRevision:0})).status).toBe(409);
  expect((await a.get('/api/workspace/mock-mail')).body.messages[0]).toMatchObject({requestId:null,requestRevision:2});
  expect(db.prepare("SELECT action FROM audit_events WHERE action LIKE 'mock_mail.request_%' ORDER BY rowid").all()).toEqual([{action:'mock_mail.request_linked'},{action:'mock_mail.request_unlinked'}]);
  expect((await a.get('/api/workspace/requests')).body).toMatchObject([{id:requestId,subject:'Synthetic request'}]);
 }finally{db.close();}
});
