import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createApp } from '../src/server/app.js';
import { openWorkspace } from '../src/server/workspace.js';
import { mockMail } from '../src/server/mail/mock.js';
import type { MailReader } from '../src/server/mail/provider.js';

const secret='synthetic-test-only-secret-with-sufficient-length';
async function signup(app:ReturnType<typeof createApp>){const agent=request.agent(app);const token=(await agent.get('/api/workspace/csrf')).body.csrf;const result=await agent.post('/api/workspace/auth/signup').set('x-csrf-token',token).send({email:'owner@example.test',password:'synthetic-password-123'});expect(result.status).toBe(201);return {agent,csrf:result.body.csrf as string};}
describe('synthetic mail adapter boundary',()=>{
 it('separates mailbox fixtures and returns defensive copies',async()=>{
  const general=await mockMail.listMessages('inbox'),studio=await mockMail.listMessages('studio');
  expect(general.map(m=>m.id)).toEqual(['mock-repair','mock-web']);expect(studio.map(m=>m.id)).toEqual(['mock-studio']);
  expect(await mockMail.getMessage('studio','mock-repair')).toBeUndefined();expect(await mockMail.getMessage('inbox','mock-studio')).toBeUndefined();
  general[0]!.subject='Changed locally';expect((await mockMail.getMessage('inbox','mock-repair'))?.subject).toBe('Example: laptop diagnostics');
 });
 it('can be disabled without preventing request and customer workflows',async()=>{
  const db=openWorkspace(':memory:');try{
   const app=createApp({db,secret},{mockMail:null});const {agent,csrf}=await signup(app);
   expect((await agent.get('/api/workspace/me')).body.mockMailEnabled).toBe(false);
   expect((await agent.get('/api/workspace/mock-mail')).status).toBe(404);
   expect((await agent.get('/api/workspace/mock-mail/boxes/inbox')).status).toBe(404);
   expect((await agent.post('/api/workspace/mock-mail/grants').set('x-csrf-token',csrf).send({})).status).toBe(404);
   expect((await agent.post('/api/workspace/requests').set('x-csrf-token',csrf).send({requesterName:'Example',requesterEmail:'test@example.test',subject:'Test request',requestKey:randomUUID()})).status).toBe(201);
   expect((await agent.get('/api/workspace/requests')).body).toMatchObject([{subject:'Test request'}]);expect((await agent.get('/api/workspace/customers')).status).toBe(200);
  }finally{db.close();}
 });
 it('isolates an adapter failure from core CRM and returns no provider error details',async()=>{
  const broken:MailReader={async listMessages(){throw new Error('simulated sensitive provider detail');},async getMessage(){throw new Error('simulated sensitive provider detail');}};
  const db=openWorkspace(':memory:');try{
   const app=createApp({db,secret},{mockMail:broken});const {agent,csrf}=await signup(app);
   expect((await agent.get('/api/workspace/me')).body.mockMailEnabled).toBe(true);
   const failed=await agent.get('/api/workspace/mock-mail');expect(failed.status).toBe(500);expect(JSON.stringify(failed.body)).not.toContain('sensitive');
   expect((await agent.post('/api/workspace/requests').set('x-csrf-token',csrf).send({requesterName:'Example',requesterEmail:'test@example.test',subject:'CRM still works',requestKey:randomUUID()})).status).toBe(201);
   expect((await agent.get('/api/workspace/requests')).body).toMatchObject([{subject:'CRM still works'}]);
  }finally{db.close();}
 });
});
