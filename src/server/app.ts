/** Stateless estimation API. This is not an invoice or payment service. */
import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import type Database from 'better-sqlite3';
import { workspaceRouter, type WorkspaceSessionConfig } from './workspace.js';
import { mockMail } from './mail/mock.js';
import type { MailReader } from './mail/provider.js';
import { calculateInvoice, currency, parseMinor } from '../domain/money.js';

const amount = z.string().max(13);
const requestSchema = z.object({
  currency: z.enum(['NGN', 'USD', 'EUR', 'GBP']),
  lines: z.array(z.object({ description: z.string().trim().min(1).max(200), quantity: z.string().regex(/^[1-9]\d{0,6}$/), unitPrice: amount }).strict()).min(1).max(100),
  taxBasisPoints: z.string().regex(/^(0|[1-9]\d{0,4})$/),
}).strict();

export function createApp(workspace?: { db: Database.Database; secret: string }, options?: { apiRateLimit?: number; mockMail?: MailReader | null; allowOwnerSignup?: boolean; sessionConfig?: WorkspaceSessionConfig }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  // Estimates may contain sensitive descriptions; prevent shared caches from retaining them.
  app.use('/api', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  app.use('/api', rateLimit({ windowMs: 60_000, limit: options?.apiRateLimit ?? 120, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many requests. Please wait and retry.' } }));
  // Allow the documented 100 estimate lines, including JSON-escaped Unicode,
  // without increasing the body limit for state-changing workspace routes.
  app.use('/api/estimate', express.json({ limit: '160kb' }));
  app.use(express.json({ limit: '16kb' }));
  if (workspace) app.use('/api/workspace', workspaceRouter(workspace.db, workspace.secret, options?.mockMail === undefined ? mockMail : options.mockMail, { allowOwnerSignup: options?.allowOwnerSignup, sessionConfig: options?.sessionConfig }));
  // Liveness only: this does not certify database health or hosting readiness.
  app.get('/api/health', (_req, res) => res.json({ status: 'ok', mode: workspace ? 'local-workspace' : 'stateless-estimator' }));
  app.post('/api/estimate', (req, res) => {
    const parsed = requestSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Check the currency, lines, quantities, prices and tax rate.' });
    try {
      const input = parsed.data;
      const totals = calculateInvoice(input.lines.map((line) => ({ description: line.description, quantity: BigInt(line.quantity), unitMinor: parseMinor(line.unitPrice) })), BigInt(input.taxBasisPoints));
      return res.json({ currency: currency(input.currency), subtotalMinor: totals.subtotalMinor.toString(), taxMinor: totals.taxMinor.toString(), totalMinor: totals.totalMinor.toString() });
    } catch (error) {
      if (error instanceof RangeError) return res.status(400).json({ error: error.message });
      return res.status(500).json({ error: 'Calculation failed.' });
    }
  });
  // Body parser errors must not expose internals or be mistaken for successful requests.
  app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const suppliedStatus = typeof error === 'object' && error !== null && 'status' in error ? error.status : undefined;
    const status = suppliedStatus === 413 ? 413 : suppliedStatus === 400 ? 400 : 500;
    res.status(status).json({ error: status === 413 ? 'Request too large.' : status === 400 ? 'Invalid request.' : 'Request failed.' });
  });
  return app;
}
