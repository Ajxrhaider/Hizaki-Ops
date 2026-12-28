/** A deliberately stateless estimator; no invoice or customer record is saved. */
import { useState, type FormEvent } from 'react';
import './styles.css';

type Line = { id: number; description: string; quantity: string; unitPrice: string };
type Result = { currency: string; subtotalMinor: string; taxMinor: string; totalMinor: string };
// Keys need only be unique within this page; no security-sensitive randomness is involved.
let nextLineId = 0;
const initialLine = (): Line => ({ id: ++nextLineId, description: '', quantity: '1', unitPrice: '' });
function formatMinor(value: string, currency: string) {
  const amount = BigInt(value);
  const whole = (amount / 100n).toLocaleString('en-US');
  return `${currency} ${whole}.${(amount % 100n).toString().padStart(2, '0')}`;
}
export function Estimator() {
  const [lines, setLines] = useState<Line[]>([initialLine()]);
  const [selectedCurrency, setCurrency] = useState('NGN');
  const [tax, setTax] = useState('0');
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  function update(id: number, field: keyof Omit<Line, 'id'>, value: string) {
    setResult(null); setError('');
    setLines((current) => current.map((line) => line.id === id ? { ...line, [field]: value } : line));
  }
  // Reset only this transient estimate; no invoices or customer records are changed.
  function resetEstimate() {
    setLines([initialLine()]); setCurrency('NGN'); setTax('0'); setResult(null); setError('');
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); setResult(null);
    try {
      const response = await fetch('/api/estimate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ currency: selectedCurrency, taxBasisPoints: tax, lines: lines.map(({ description, quantity, unitPrice }) => ({ description, quantity, unitPrice })) }) });
      const data: unknown = await response.json();
      if (!response.ok) throw new Error(typeof data === 'object' && data !== null && 'error' in data && typeof data.error === 'string' ? data.error : 'Calculation failed.');
      if (typeof data !== 'object' || data === null || !('currency' in data) || !('subtotalMinor' in data) || !('taxMinor' in data) || !('totalMinor' in data) || typeof data.currency !== 'string' || typeof data.subtotalMinor !== 'string' || typeof data.taxMinor !== 'string' || typeof data.totalMinor !== 'string' || ![data.subtotalMinor, data.taxMinor, data.totalMinor].every((x) => /^\d+$/.test(x))) throw new Error('Unexpected server response.');
      setResult(data as Result);
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to reach the server. Please retry.'); }
    finally { setBusy(false); }
  }
  return <><a className="skip" href="#main">Skip to content</a><header className="header"><div className="brand"><span className="mark">H<span>.</span></span><div><strong>HIZAKI <span>OPS</span></strong><small>BUSINESS OPERATIONS</small></div></div><span className="status"><i />EARLY FOUNDATION</span></header>
    <main id="main" className="layout"><section className="intro"><p className="eyebrow">HIZAKI OPS / BILLING TOOLS</p><h1>Plan with <span>precision.</span></h1><p>A simple invoice estimator for your next engagement. Calculate a clear subtotal, tax and total before creating an invoice.</p><div className="notice"><strong>Estimates only</strong><p>Nothing is saved or issued. Do not enter confidential customer information. CRM, accounts, invoices and payments are still in development.</p></div><div className="detail"><span>01</span><div><strong>Exact by design</strong><p>Amounts are calculated in minor currency units, not floating-point numbers.</p></div></div><div className="detail"><span>02</span><div><strong>Your data stays temporary</strong><p>Inputs are sent to the server for calculation and are not stored by this tool.</p></div></div></section>
    <section className="workspace" aria-labelledby="estimator-title"><div className="card-head"><div><p className="eyebrow">WORKSPACE / 01</p><h2 id="estimator-title">Invoice estimator</h2><p>Build an estimate with up to 100 line items.</p></div><span className="badge">NO SAVED DATA</span></div><form onSubmit={submit}><div className="settings"><label>Currency<select value={selectedCurrency} onChange={(e) => { setCurrency(e.target.value); setResult(null); }} disabled={busy}>{['NGN', 'USD', 'EUR', 'GBP'].map((c) => <option key={c}>{c}</option>)}</select></label><label>Tax rate <span className="help">in basis points · 100 = 1%</span><input type="number" min="0" max="10000" step="1" required value={tax} onChange={(e) => { setTax(e.target.value); setResult(null); }} disabled={busy} /></label></div><div className="section-title"><div><h3>Line items</h3><p>Add the services or products you want to estimate.</p></div><span>{lines.length} / 100</span></div><div className="lines">{lines.map((line, index) => <fieldset className="line" key={line.id} disabled={busy}><legend>ITEM {String(index + 1).padStart(2, '0')}</legend><label className="description">Description<input required maxLength={200} value={line.description} placeholder="e.g. Website design" onChange={(e) => update(line.id, 'description', e.target.value)} /></label><label>Quantity<input required type="number" min="1" max="1000000" step="1" value={line.quantity} onChange={(e) => update(line.id, 'quantity', e.target.value)} /></label><label>Unit price<input required inputMode="decimal" pattern="(0|[1-9][0-9]{0,9})(\.[0-9]{1,2})?" value={line.unitPrice} placeholder="0.00" onChange={(e) => update(line.id, 'unitPrice', e.target.value)} /></label><button className="remove" type="button" disabled={lines.length === 1} title={lines.length === 1 ? 'At least one item is required' : 'Remove item'} aria-label={`Remove item ${index + 1}`} onClick={() => { setLines(lines.filter((item) => item.id !== line.id)); setResult(null); }}>×</button></fieldset>)}</div><button className="secondary" type="button" disabled={busy || lines.length >= 100} onClick={() => { setLines([...lines, initialLine()]); setResult(null); }}>+ Add line item</button>{lines.length >= 100 && <p className="help">Maximum of 100 items reached.</p>} <button className="secondary" type="button" disabled={busy} onClick={resetEstimate}>Clear estimate</button><div className="actions"><button className="primary" disabled={busy} type="submit">{busy ? 'Calculating…' : 'Calculate estimate'} <span aria-hidden="true">↗</span></button></div>{error && <p className="error" role="alert">{error} Check your entries and try again.</p>}</form><div className="result" aria-live="polite"><div className="result-head"><h3>Estimate summary</h3><span>{result ? 'CALCULATED' : 'AWAITING INPUT'}</span></div>{result ? <><div><span>Subtotal</span><strong>{formatMinor(result.subtotalMinor, result.currency)}</strong></div><div><span>Estimated tax</span><strong>{formatMinor(result.taxMinor, result.currency)}</strong></div><div className="total"><span>Estimated total</span><strong>{formatMinor(result.totalMinor, result.currency)}</strong></div></> : <p>Add your items and calculate to see the breakdown here.</p>}<small>Tax is calculated on the subtotal and rounded half up. Verify rates and calculations with a qualified professional.</small></div></section></main><footer>HIZAKI OPS <span>·</span> INDEPENDENT OPERATIONS SOFTWARE <span>·</span> EARLY DEVELOPMENT</footer></>;
}

