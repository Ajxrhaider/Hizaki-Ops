/** Billing arithmetic must remain exact and reject malformed inputs. */
import { describe, expect, it } from 'vitest';
import { calculateInvoice, currency, outstanding, parseMinor } from '../src/domain/money.js';

describe('money', () => {
  it('parses decimal strings without floating point', () => {
    expect(parseMinor('0.01')).toBe(1n);
    expect(parseMinor('19.9')).toBe(1990n);
    expect(parseMinor('9999999999.99')).toBe(999999999999n);
  });
  it.each(['-1', '1.001', '01', '1e2', 'NaN', '1.', '', '10000000000', ' 1'])('rejects %s', (value) => {
    expect(() => parseMinor(value)).toThrow();
  });
  it('enforces an explicit supported currency', () => {
    expect(currency('NGN')).toBe('NGN');
    expect(() => currency('JPY')).toThrow();
    expect(() => currency('ngn')).toThrow();
  });
  it('rounds subtotal tax half up in basis points', () => {
    expect(calculateInvoice([{ description: 'Service', quantity: 1n, unitMinor: 10n }], 500n))
      .toEqual({ subtotalMinor: 10n, taxMinor: 1n, totalMinor: 11n });
    expect(calculateInvoice([{ description: 'Service', quantity: 3n, unitMinor: 1250n }], 750n))
      .toEqual({ subtotalMinor: 3750n, taxMinor: 281n, totalMinor: 4031n });
  });
  it('rejects invalid lines, tax, and overflowing totals', () => {
    expect(() => calculateInvoice([], 0n)).toThrow();
    expect(() => calculateInvoice([{ description: ' ', quantity: 1n, unitMinor: 1n }], 0n)).toThrow();
    expect(() => calculateInvoice([{ description: 'x', quantity: 0n, unitMinor: 1n }], 0n)).toThrow();
    expect(() => calculateInvoice([{ description: 'x', quantity: 2n, unitMinor: 999999999999n }], 0n)).toThrow();
    expect(() => calculateInvoice([{ description: 'x', quantity: 1n, unitMinor: 1n }], 10001n)).toThrow();
  });
  it('tracks remaining balance and rejects overpayments', () => {
    expect(outstanding(4031n, [1000n, 3000n])).toBe(31n);
    expect(() => outstanding(100n, [101n])).toThrow();
    expect(() => outstanding(100n, [0n])).toThrow();
    expect(() => outstanding(100n, [100n, 1n])).toThrow();
  });
});
