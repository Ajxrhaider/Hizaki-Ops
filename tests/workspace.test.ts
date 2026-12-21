/** Authorization, tenant isolation, CSRF and transactional workflow tests. */
import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { openWorkspace } from '../src/server/workspace.js';
import { createApp } from '../src/server/app.js';
const db = openWorkspace(':memory:');
const app = createApp({ db, secret: 'synthetic-test-only-secret-with-sufficient-length' });
afterAll(() => db.close());
async function signup(email: string) { const agent = request.agent(app); const token = (await agent.get('/api/workspace/csrf')).body.csrf as string; const result = await agent.post('/api/workspace/auth/signup').set('x-csrf-token', token).send({ email, password: 'synthetic-password-123' }); expect(result.status).toBe(201); return { agent, csrf: result.body.csrf as string }; }
describe('workspace', () => {
 it('rejects unauthenticated and CSRF-less requests', async () => { expect((await request(app).get('/api/workspace/leads')).status).toBe(401); expect((await request(app).post('/api/workspace/auth/signup').send({})).status).toBe(403); });
 it('runs a scoped lead → customer → engagement and ticket workflow', async () => {
  const a = await signup('owner-a@example.test'); const b = await signup('owner-b@example.test');
  expect((await a.agent.get('/api/workspace/me')).body.organization).toBe('Hizaki Labs');
  expect((await b.agent.get('/api/workspace/me')).body.organization).toBe('Hizaki Labs');
  expect((await a.agent.post('/api/workspace/leads').set('x-csrf-token',a.csrf).send({name:'Synthetic Lead',email:'lead@example.test'})).status).toBe(201);
  expect((await a.agent.post('/api/workspace/leads').set('x-csrf-token',a.csrf).send({name:'',email:'invalid'})).status).toBe(400);
  const leads=(await a.agent.get('/api/workspace/leads')).body as {id:string}[]; expect(leads).toHaveLength(1); expect((await b.agent.get('/api/workspace/leads')).body).toHaveLength(0);
  expect((await b.agent.post(`/api/workspace/leads/${leads[0]!.id}/convert`).set('x-csrf-token',b.csrf)).status).toBe(404);
  const conversion=await a.agent.post(`/api/workspace/leads/${leads[0]!.id}/convert`).set('x-csrf-token',a.csrf); expect(conversion.status).toBe(201); const customerId=conversion.body.id as string;
  expect((await a.agent.post(`/api/workspace/leads/${leads[0]!.id}/convert`).set('x-csrf-token',a.csrf)).status).toBe(404);
  expect((await b.agent.post('/api/workspace/engagements').set('x-csrf-token',b.csrf).send({customerId,title:'Hidden'})).status).toBe(404);
  const engagement=await a.agent.post('/api/workspace/engagements').set('x-csrf-token',a.csrf).send({customerId,title:'Project'}); expect(engagement.status).toBe(201);
  const ticket=await a.agent.post('/api/workspace/tickets').set('x-csrf-token',a.csrf).send({customerId,title:'Question'}); expect(ticket.status).toBe(201);
  expect((await b.agent.post(`/api/workspace/tickets/${ticket.body.id}/complete`).set('x-csrf-token',b.csrf)).status).toBe(404);
  expect((await a.agent.post(`/api/workspace/tickets/${ticket.body.id}/complete`).set('x-csrf-token',a.csrf)).status).toBe(204);
  const overview=await a.agent.get('/api/workspace/overview'); expect(overview.body).toMatchObject({leads:1,customers:1,engagements:1,tickets:1}); expect(overview.body.activity.length).toBeGreaterThanOrEqual(5);
  expect((await a.agent.post('/api/workspace/auth/logout').set('x-csrf-token',a.csrf)).status).toBe(204); expect((await a.agent.get('/api/workspace/me')).status).toBe(401);
 });
 it('requires correct credentials and regenerates session on login', async()=> { const u=await signup('login@example.test'); await u.agent.post('/api/workspace/auth/logout').set('x-csrf-token',u.csrf); const token=(await u.agent.get('/api/workspace/csrf')).body.csrf; expect((await u.agent.post('/api/workspace/auth/login').set('x-csrf-token',token).send({email:'login@example.test',password:'wrong-password-123'})).status).toBe(401); const result=await u.agent.post('/api/workspace/auth/login').set('x-csrf-token',token).send({email:'login@example.test',password:'synthetic-password-123'}); expect(result.status).toBe(200); expect(result.body.csrf).not.toBe(token); });
});
