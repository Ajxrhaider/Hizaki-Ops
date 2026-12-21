/** Tenant-scoped, local-only invoice and payment persistence. */
import type { Router, Request, RequestHandler } from 'express';
import type Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { calculateInvoice, parseMinor } from '../domain/money.js';
import type { User } from './workspace.js';

const invoiceInput = z.object({
  customerId: z.uuid(), engagementId: z.uuid(), requestKey: z.uuid(), currency: z.enum(['NGN','USD','EUR','GBP']),
  taxBasisPoints: z.string().regex(/^(0|[1-9]\d{0,4})$/),
  lines: z.array(z.object({ description: z.string().trim().min(1).max(200), quantity: z.string().regex(/^[1-9]\d{0,6}$/), unitPrice: z.string().max(13) }).strict()).min(1).max(100),
}).strict();
const paymentInput = z.object({ amount: z.string().max(13), requestKey: z.uuid() }).strict();
type Invoice = { id: string; customer_id: string; engagement_id: string; currency: string; tax_basis_points: number; subtotal_minor: number; tax_minor: number; total_minor: number; created_at: string };
type StoredLine = { description: string; quantity: number; unit_minor: number };
type Payment = { id: string; invoice_id: string; amount_minor: number };

export function registerBillingRoutes(router: Router, db: Database.Database, requireUser: RequestHandler, findUser: (request: Request) => User | undefined, audit: (user: User, action: string, record: string) => void) {
  router.get('/invoices', requireUser, (req, res) => {
    const user = findUser(req)!;
    const invoices = db.prepare(`SELECT i.id, i.currency, i.total_minor, i.created_at, c.name AS customer, e.title AS engagement,
      COALESCE((SELECT SUM(p.amount_minor) FROM payments p WHERE p.org_id=i.org_id AND p.invoice_id=i.id),0) AS paid_minor
      FROM invoices i JOIN customers c ON c.org_id=i.org_id AND c.id=i.customer_id
      JOIN engagements e ON e.org_id=i.org_id AND e.id=i.engagement_id WHERE i.org_id=? ORDER BY i.rowid DESC`).all(user.org_id) as (Invoice & { paid_minor: number })[];
    res.json(invoices.map(i => ({ ...i, outstanding_minor: i.total_minor - i.paid_minor })));
  });
  router.get('/invoices/:id', requireUser, (req, res) => {
    const user = findUser(req)!;
    const invoice = db.prepare('SELECT id, customer_id, engagement_id, currency, tax_basis_points, subtotal_minor, tax_minor, total_minor, created_at FROM invoices WHERE org_id=? AND id=?').get(user.org_id, req.params.id) as Invoice | undefined;
    if (!invoice) return res.status(404).json({ error: 'Invoice not found.' });
    const lines = db.prepare('SELECT description, quantity, unit_minor FROM invoice_lines WHERE org_id=? AND invoice_id=? ORDER BY rowid').all(user.org_id, invoice.id);
    const payments = db.prepare('SELECT id, amount_minor, created_at FROM payments WHERE org_id=? AND invoice_id=? ORDER BY rowid').all(user.org_id, invoice.id) as { amount_minor: number }[];
    return res.json({ ...invoice, lines, payments, outstanding_minor: invoice.total_minor - payments.reduce((sum,payment) => sum + payment.amount_minor, 0) });
  });
  router.post('/invoices', requireUser, (req, res) => {
    const user = findUser(req)!; const parsed = invoiceInput.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Check the customer, engagement, currency, tax and line items.' });
    const value = parsed.data;
    try {
      const lines = value.lines.map(line => ({ description: line.description, quantity: BigInt(line.quantity), unitMinor: parseMinor(line.unitPrice) }));
      const totals = calculateInvoice(lines, BigInt(value.taxBasisPoints));
      if (totals.totalMinor === 0n) return res.status(400).json({ error: 'Invoice total must be greater than zero.' });
      const result = db.transaction(() => {
        const previous = db.prepare('SELECT * FROM invoices WHERE org_id=? AND request_key=?').get(user.org_id, value.requestKey) as Invoice | undefined;
        if (previous) {
          const old = db.prepare('SELECT description,quantity,unit_minor FROM invoice_lines WHERE org_id=? AND invoice_id=? ORDER BY rowid').all(user.org_id, previous.id) as StoredLine[];
          const same = previous.customer_id === value.customerId && previous.engagement_id === value.engagementId && previous.currency === value.currency && previous.tax_basis_points === Number(value.taxBasisPoints) && old.length === lines.length && old.every((line,i) => line.description === lines[i]?.description && BigInt(line.quantity) === lines[i]?.quantity && BigInt(line.unit_minor) === lines[i]?.unitMinor);
          return { status: same ? 200 : 409, id: previous.id };
        }
        const match = db.prepare('SELECT id FROM engagements WHERE id=? AND org_id=? AND customer_id=?').get(value.engagementId,user.org_id,value.customerId);
        if (!match) return { status: 404, id: '' };
        const invoiceId = randomUUID();
        db.prepare('INSERT INTO invoices(id,org_id,customer_id,engagement_id,currency,tax_basis_points,subtotal_minor,tax_minor,total_minor,request_key) VALUES(?,?,?,?,?,?,?,?,?,?)').run(invoiceId,user.org_id,value.customerId,value.engagementId,value.currency,Number(value.taxBasisPoints),Number(totals.subtotalMinor),Number(totals.taxMinor),Number(totals.totalMinor),value.requestKey);
        const insert = db.prepare('INSERT INTO invoice_lines(id,org_id,invoice_id,description,quantity,unit_minor) VALUES(?,?,?,?,?,?)');
        for (const line of lines) insert.run(randomUUID(),user.org_id,invoiceId,line.description,Number(line.quantity),Number(line.unitMinor));
        audit(user,'invoice.issued',invoiceId); return { status: 201, id: invoiceId };
      }).immediate();
      if (result.status === 404) return res.status(404).json({ error: 'Customer engagement not found.' });
      if (result.status === 409) return res.status(409).json({ error: 'Request key was already used for different invoice details.' });
      return res.status(result.status).json({ id: result.id });
    } catch (error) { if (error instanceof RangeError) return res.status(400).json({ error: error.message }); throw error; }
  });
  router.post('/invoices/:id/payments', requireUser, (req, res) => {
    const user = findUser(req)!; const parsed = paymentInput.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Enter a valid amount and request key.' });
    try {
      const amount = parseMinor(parsed.data.amount);
      if (amount <= 0n) return res.status(400).json({ error: 'Payment must be greater than zero.' });
      const result = db.transaction(() => {
        const invoice = db.prepare('SELECT id,total_minor FROM invoices WHERE org_id=? AND id=?').get(user.org_id,req.params.id) as Invoice | undefined;
        if (!invoice) return { status: 404, id: '' };
        const previous = db.prepare('SELECT id,invoice_id,amount_minor FROM payments WHERE org_id=? AND request_key=?').get(user.org_id,parsed.data.requestKey) as Payment | undefined;
        if (previous) return { status: previous.invoice_id === invoice.id && BigInt(previous.amount_minor) === amount ? 200 : 409, id: previous.id };
        const paid = (db.prepare('SELECT COALESCE(SUM(amount_minor),0) AS amount FROM payments WHERE org_id=? AND invoice_id=?').get(user.org_id,invoice.id) as { amount: number }).amount;
        if (amount > BigInt(invoice.total_minor - paid)) return { status: 422, id: '' };
        const paymentId = randomUUID();
        db.prepare('INSERT INTO payments(id,org_id,invoice_id,amount_minor,request_key) VALUES(?,?,?,?,?)').run(paymentId,user.org_id,invoice.id,Number(amount),parsed.data.requestKey);
        audit(user,'payment.recorded',paymentId); return { status: 201, id: paymentId };
      }).immediate();
      if (result.status === 404) return res.status(404).json({ error: 'Invoice not found.' });
      if (result.status === 409) return res.status(409).json({ error: 'Request key was already used for a different payment.' });
      if (result.status === 422) return res.status(422).json({ error: 'Payment exceeds the outstanding balance.' });
      return res.status(result.status).json({ id: result.id });
    } catch (error) { if (error instanceof RangeError) return res.status(400).json({ error: error.message }); throw error; }
  });
}
