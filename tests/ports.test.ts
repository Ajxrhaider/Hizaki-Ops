/** The backend and the real Vite proxy must agree without using reserved ports. */
import { afterEach, describe, expect, it } from 'vitest';
import { resolveConfig } from 'vite';
import { apiPort, DEFAULT_API_PORT } from '../src/config/ports.js';
const original = process.env.HIZAKI_API_PORT;
afterEach(() => { if (original === undefined) delete process.env.HIZAKI_API_PORT; else process.env.HIZAKI_API_PORT = original; });
describe('local API port', () => {
 it('uses a dedicated default and rejects reserved or invalid ports', () => {
  expect(apiPort(undefined)).toBe(4317); expect(DEFAULT_API_PORT).toBe(4317); expect(apiPort('4321')).toBe(4321);
  for (const input of ['', '3000', '3001', '0', '65536', '-1', '1.5', '3e3', ' 4317 ']) expect(() => apiPort(input)).toThrow('HIZAKI_API_PORT');
 });
 for (const configured of [undefined, '4321']) it(`routes Vite to the configured port ${configured ?? 'by default'}`, async () => {
  if (configured === undefined) delete process.env.HIZAKI_API_PORT; else process.env.HIZAKI_API_PORT = configured;
  const config = await resolveConfig({ configFile: 'vite.config.ts' }, 'serve');
  expect(config.server.proxy?.['/api']).toBe(`http://127.0.0.1:${configured ?? '4317'}`);
 });
});
