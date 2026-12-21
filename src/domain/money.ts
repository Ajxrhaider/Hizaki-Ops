/** Exact invoice calculations. Values are minor units; never pass floats. */
export type Currency = 'NGN' | 'USD' | 'EUR' | 'GBP';
export interface LineItem { description: string; quantity: bigint; unitMinor: bigint }
export interface InvoiceTotals { subtotalMinor: bigint; taxMinor: bigint; totalMinor: bigint }
const currencies: ReadonlySet<string> = new Set(['NGN', 'USD', 'EUR', 'GBP']);
const MAX_MINOR = 999_999_999_999n;
const MAX_QUANTITY = 1_000_000n;

/** Only explicitly supported two-decimal currencies are accepted. */
export function currency(value: string): Currency {
  if (!currencies.has(value)) throw new RangeError('Unsupported currency');
  return value as Currency;
}

/** Parse non-negative decimal text exactly, rejecting ambiguous numeric inputs. */
export function parseMinor(value: string): bigint {
  if (typeof value !== 'string' || !/^(0|[1-9]\d{0,9})(\.\d{1,2})?$/.test(value)) {
    throw new RangeError('Amount must be a non-negative decimal with at most two decimal places');
  }
  const [whole = '', fraction = ''] = value.split('.');
  const minor = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
  if (minor > MAX_MINOR) throw new RangeError('Amount exceeds limit');
  return minor;
}

/** Tax is calculated once on the subtotal, in basis points, rounded half up. */
export function calculateInvoice(lines: readonly LineItem[], taxBasisPoints: bigint): InvoiceTotals {
  if (!Array.isArray(lines) || lines.length === 0 || lines.length > 1000) throw new RangeError('Invoice requires 1–1000 lines');
  if (typeof taxBasisPoints !== 'bigint' || taxBasisPoints < 0n || taxBasisPoints > 10_000n) throw new RangeError('Invalid tax rate');
  let subtotalMinor = 0n;
  for (const line of lines as readonly LineItem[]) {
    if (!line || typeof line.description !== 'string' || !line.description.trim() || line.description.length > 200 ||
        typeof line.quantity !== 'bigint' || line.quantity < 1n || line.quantity > MAX_QUANTITY ||
        typeof line.unitMinor !== 'bigint' || line.unitMinor < 0n || line.unitMinor > MAX_MINOR) throw new RangeError('Invalid line item');
    subtotalMinor += line.quantity * line.unitMinor;
    if (subtotalMinor > MAX_MINOR) throw new RangeError('Subtotal exceeds limit');
  }
  const taxMinor = (subtotalMinor * taxBasisPoints + 5_000n) / 10_000n;
  const totalMinor = subtotalMinor + taxMinor;
  if (totalMinor > MAX_MINOR) throw new RangeError('Total exceeds limit');
  return { subtotalMinor, taxMinor, totalMinor };
}

/** This pure calculation is not a substitute for a transactional payment write. */
export function outstanding(totalMinor: bigint, paymentsMinor: readonly bigint[]): bigint {
  if (typeof totalMinor !== 'bigint' || totalMinor < 0n || totalMinor > MAX_MINOR || !Array.isArray(paymentsMinor)) throw new RangeError('Invalid total or payments');
  let balance = totalMinor;
  for (const payment of paymentsMinor) {
    if (typeof payment !== 'bigint' || payment <= 0n || payment > balance) throw new RangeError('Invalid or excessive payment');
    balance -= payment;
  }
  return balance;
}
