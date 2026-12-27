/** API tests cover validation, exact arithmetic and safe errors. */
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/server/app.js';
import { openWorkspace } from '../src/server/workspace.js';
const app = createApp();
const valid = { currency: 'NGN', taxBasisPoints: '750', lines: [{ description: 'Design', quantity: '3', unitPrice: '12.50' }] };
describe('stateless estimate API', () => {
  it('reports its actual mode', async () => { const res = await request(app).get('/api/health'); expect(res.body).toEqual({ status: 'ok', mode: 'stateless-estimator' }); expect(res.headers['cache-control']).toBe('no-store'); });
  it('identifies workspace mode without claiming readiness', async () => {
    const db=openWorkspace(':memory:');
    try {
      const res=await request(createApp({db,secret:'synthetic-test-only-secret-with-sufficient-length'})).get('/api/health');
      expect(res.body).toEqual({status:'ok',mode:'local-workspace'});
      expect(res.headers['cache-control']).toBe('no-store');
    } finally {db.close();}
  });
  it('calculates exact totals', async () => { const res = await request(app).post('/api/estimate').send(valid); expect(res.status).toBe(200); expect(res.body).toEqual({ currency: 'NGN', subtotalMinor: '3750', taxMinor: '281', totalMinor: '4031' }); });
  it.each([{ ...valid, currency: 'JPY' }, { ...valid, taxBasisPoints: '10001' }, { ...valid, lines: [] }, { ...valid, lines: [{ description: 'x', quantity: '1', unitPrice: '1.001' }] }, { ...valid, secret: 'unexpected' }])('rejects invalid input', async (input) => { expect((await request(app).post('/api/estimate').send(input)).status).toBe(400); });
  it('accepts 100 valid long line descriptions within the documented limit', async () => {
    const lines = Array.from({ length: 100 }, () => ({ description: 'a'.repeat(200), quantity: '1', unitPrice: '0.01' }));
    const res = await request(app).post('/api/estimate').send({ ...valid, lines });
    expect(res.status).toBe(200); expect(res.body.totalMinor).toBe('108');
  });
  it('keeps the smaller body limit on workspace routes', async () => {
    const res = await request(app).post('/api/workspace/anything').send({ x: 'a'.repeat(20000) });
    expect(res.status).toBe(413);
  });
  it('rejects malformed JSON safely', async () => { const res = await request(app).post('/api/estimate').set('Content-Type', 'application/json').send('{bad'); expect(res.status).toBe(400); expect(res.body.error).toBe('Invalid request.'); });
  it('rejects oversized bodies without exposing internal errors', async () => { const res = await request(app).post('/api/estimate').set('Content-Type', 'application/json').send(JSON.stringify({ x: 'a'.repeat(170000) })); expect(res.status).toBe(413); expect(res.body.error).toBe('Request too large.'); });
});
