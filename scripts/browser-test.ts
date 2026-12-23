/** Exercise the real UI and API at desktop and mobile sizes with synthetic input. */
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';
import chromium from '@sparticuz/chromium';
import { chromium as playwright } from 'playwright-core';
import { createApp } from '../src/server/app.js';
import { openWorkspace } from '../src/server/workspace.js';

let browser: Awaited<ReturnType<typeof playwright.launch>> | undefined;
try {
  browser = await playwright.launch({ executablePath: await chromium.executablePath(), args: chromium.args.filter((arg) => arg !== '--disable-web-security' && arg !== '--allow-running-insecure-content'), headless: true });
  for (const viewport of [{ width: 1440, height: 900 }, { width: 375, height: 812 }]) {
    // Independent in-memory servers prevent one viewport consuming the other's rate limit.
    const db = openWorkspace(':memory:');
    const api = createApp({ db, secret: 'synthetic-browser-test-secret-with-sufficient-length' }).listen(0, '127.0.0.1');
    await new Promise<void>((resolve, reject) => { api.once('listening', resolve); api.once('error', reject); });
    const address = api.address();
    if (!address || typeof address === 'string') throw new Error('API did not obtain a port');
    const vite = await createServer({ configFile: false, plugins: [react()], server: { host: '127.0.0.1', port: 0, proxy: { '/api': `http://127.0.0.1:${address.port}` } } });
    try {
    await vite.listen();
    const site = vite.httpServer?.address();
    if (!site || typeof site === 'string') throw new Error('Vite did not obtain a port');
    const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
    const events: string[] = [];
    const checkLayout = async () => {
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false, `unexpected horizontal overflow at ${viewport.width}px on ${page.url()}`);
    };
    page.on('response', response => { if (response.url().includes('/api/workspace/')) events.push(`${response.request().method()} ${new URL(response.url()).pathname} ${response.status()}`); });
    try {
      await page.route('**/api/workspace/me', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Unavailable' }) }));
      await page.goto(`http://127.0.0.1:${site.port}`, { waitUntil: 'networkidle' });
      await page.getByRole('heading', { name: 'Workspace unavailable' }).waitFor();
      await page.unroute('**/api/workspace/me');
      await page.getByRole('button', { name: 'Retry' }).click();
      assert.equal(await page.title(), 'Hizaki Ops | Invoice estimator');
      assert.equal(await page.getByLabel('Organization name').count(), 0);
      await page.getByRole('button', {name:'First-time setup'}).click();
      await page.getByLabel('Email', { exact: true }).fill(`owner${viewport.width}@example.test`);
      await page.getByLabel('Password').fill('synthetic-password-123');
      await page.getByRole('button', { name: 'Create workspace', exact: true }).click();
      await page.getByText('Hizaki Labs', { exact: true }).waitFor();
      await page.getByRole('heading', {name:'Your operations, in view.'}).waitFor();
      await checkLayout();
      if (viewport.width === 1440) {
        await page.getByRole('link', {name:'Team',exact:true}).click();
        await page.getByLabel('Invitee email').fill('viewer-browser@example.test');
        await page.getByRole('button', {name:'Create invitation'}).click();
        const invitation = await page.getByLabel('Invitation code').inputValue();
        const viewer = await browser.newPage({viewport});
        try {
          await viewer.goto(`http://127.0.0.1:${site.port}`);
          await viewer.getByRole('button',{name:'Accept invitation',exact:true}).click();
          await viewer.getByLabel('Email',{exact:true}).fill('viewer-browser@example.test');
          await viewer.getByLabel('Password').fill('synthetic-password-123');
          await viewer.getByLabel('Invitation code').fill(invitation);
          await viewer.getByRole('button',{name:'Accept invitation',exact:true}).first().click();
          await viewer.getByText(/Read-only access/).waitFor();
          assert.equal(await viewer.getByRole('link',{name:'Team',exact:true}).count(),0);
          await viewer.getByRole('link',{name:'Leads',exact:true}).click();
          await viewer.getByLabel('Name',{exact:true}).fill('Blocked');
          await viewer.getByLabel('Email',{exact:true}).fill('blocked@example.test');
          await viewer.getByRole('button',{name:'Add record'}).click();
          await viewer.getByText('Your role is read-only.').waitFor();
        } finally { await viewer.close(); }
      }
      await page.getByRole('link', { name: 'Leads', exact: true }).click();
      await page.getByRole('heading', {name:'Leads', exact:true}).waitFor();
      await checkLayout();
      await page.getByLabel('Name', { exact: true }).fill('Synthetic Lead');
      await page.getByLabel('Email', { exact: true }).fill('lead@example.test');
      await page.getByRole('button', { name: 'Add record' }).click();
      page.once('dialog', dialog => dialog.accept());
      await page.getByRole('button', { name: 'Convert' }).click();
      await page.getByText(/lead@example.test.*converted/).waitFor();
      await page.getByRole('link', { name: 'Engagements', exact: true }).click();
      await page.getByRole('heading', { name: 'Engagements', exact: true }).waitFor();
      await checkLayout();
      await page.getByLabel('Customer').selectOption({ label: 'Synthetic Lead' });
      await page.getByLabel('Title', { exact: true }).fill('Synthetic engagement');
      await page.getByRole('button', { name: 'Add record' }).click();
      await page.getByText('Synthetic engagement', { exact: true }).waitFor();
      await page.getByRole('link', { name: 'Customers', exact: true }).click();
      await page.getByRole('heading', {name:'Customers',exact:true}).waitFor();
      await checkLayout();
      await page.getByRole('button', {name:'View customer'}).click();
      await page.getByLabel('New note').fill('Synthetic customer note');
      await page.getByRole('button', {name:'Add note'}).click();
      await page.getByText('Synthetic customer note').waitFor();
      await page.getByLabel('Follow-up title').fill('Synthetic check in');
      await page.getByLabel('Due date (optional)').fill('2026-12-30');
      await page.getByRole('button', {name:'Add follow-up'}).click();
      await page.getByText('Synthetic check in').waitFor();
      page.once('dialog', dialog => dialog.accept());
      await page.getByRole('button', {name:'Complete follow-up'}).click();
      await page.getByText('Due 2026-12-30 · completed').waitFor();
      await page.getByLabel('Follow-up title').fill('Synthetic overdue call');
      await page.getByLabel('Due date (optional)').fill('2000-01-01');
      await page.getByRole('button', {name:'Add follow-up'}).click();
      await page.getByText('Synthetic overdue call',{exact:true}).waitFor();
      await page.getByRole('link',{name:'Follow-ups',exact:true}).click();
      await page.getByRole('heading',{name:'Follow-ups',exact:true}).waitFor();
      await page.getByLabel('Show follow-ups').selectOption('overdue');
      await page.getByText('Synthetic overdue call',{exact:true}).waitFor();
      await page.getByLabel('Search follow-ups').fill('does not match');
      await page.getByText('No matching follow-ups.').waitFor();
      await page.getByLabel('Search follow-ups').fill('Synthetic');
      page.once('dialog',dialog=>dialog.accept());
      await page.getByRole('button',{name:'Complete: Synthetic overdue call'}).click();
      await page.getByText('No follow-ups in this view.').waitFor();
      await page.getByLabel('Show follow-ups').selectOption('completed');
      await page.getByText('Synthetic overdue call',{exact:true}).waitFor();
      await checkLayout();
      await page.getByRole('link',{name:'View customer: Synthetic Lead'}).first().click();
      await page.getByRole('heading',{name:'Synthetic Lead',exact:true}).waitFor();
      await page.getByText('Synthetic customer note').waitFor();

      await checkLayout();
      await page.getByRole('button', {name:'Close details'}).click();
      await page.getByRole('link', { name: 'Workstreams', exact: true }).click();
      await page.getByRole('heading', {name:'Workstreams',exact:true}).waitFor();
      await checkLayout();
      await page.getByRole('link', { name: /Technical services/ }).click();
      await page.getByRole('heading', {name:'Technical services'}).waitFor();
      await checkLayout();
      await page.getByLabel('Engagement').selectOption({ label: 'Synthetic Lead · Synthetic engagement' });
      await page.getByLabel('Work order title').fill('Synthetic diagnosis');
      await page.getByRole('button', { name: 'Add work order' }).click();
      await page.getByRole('button', { name: 'Open work order' }).click();
      await page.getByLabel('Task title').fill('Check device');
      await page.getByRole('button', { name: 'Add task' }).click();
      await page.getByLabel('Check device').click();
      await page.getByText(/1\/1 tasks/).waitFor();
      await page.getByLabel('Status').selectOption('in_progress');
      await page.getByText(/in progress/).waitFor();
      await page.getByRole('link', {name:'Technical bench',exact:true}).click();
      await page.getByRole('heading', {name:'Technical bench'}).waitFor();
      await page.getByLabel('Work order', {exact:true}).selectOption({label:'Synthetic Lead · Synthetic diagnosis · Synthetic engagement'});
      await page.getByLabel('Device or equipment').fill('Synthetic laptop');
      await page.getByLabel('Reported issue and intake observations').fill('Does not start');
      await page.getByLabel('Stage').selectOption('diagnosing');
      page.once('dialog', dialog => dialog.dismiss());
      await page.getByRole('link', {name:'Overview',exact:true}).click();
      await page.getByRole('heading', {name:'Technical bench'}).waitFor();
      await page.getByRole('button', {name:'Save details'}).click();
      await page.getByText('Saved.', {exact:true}).waitFor();
      await checkLayout();
      await page.getByRole('button', {name:'Reload record'}).click();
      assert.equal(await page.getByLabel('Device or equipment').inputValue(),'Synthetic laptop');
      await page.getByRole('link', {name:'Workstreams',exact:true}).click();
      await page.getByRole('link', { name: /Creative production/ }).click();
      await page.getByText('No work orders in this workstream yet.').waitFor();
      await page.getByLabel('Engagement').selectOption({label:'Synthetic Lead · Synthetic engagement'});
      await page.getByLabel('Work order title').fill('Synthetic video');
      await page.getByRole('button', {name:'Add work order'}).click();
      await page.getByText('Synthetic video',{exact:true}).waitFor();
      await page.getByRole('link', {name:'Creative studio',exact:true}).click();
      await page.getByRole('heading', {name:'Creative studio'}).waitFor();
      await page.getByLabel('Work order', {exact:true}).selectOption({label:'Synthetic Lead · Synthetic video · Synthetic engagement'});
      await page.getByLabel('Deliverable').fill('Synthetic video');
      await page.getByLabel('Creative brief and scope').fill('Edit a short video');
      await page.getByLabel('Stage').selectOption('review');
      await page.getByRole('button', {name:'Save details'}).click();
      await page.getByText('Saved.', {exact:true}).waitFor();
      await checkLayout();

      await page.getByRole('link', { name: 'Billing', exact: true }).click();
      await page.getByRole('heading', { name: 'Invoices & payments' }).waitFor();
      await checkLayout();
      await page.getByLabel('Customer').selectOption({ label: 'Synthetic Lead' });
      await page.getByLabel('Engagement').selectOption({ label: 'Synthetic engagement' });
      await page.getByLabel('Line description').fill('Synthetic work');
      await page.getByLabel('Unit price', { exact: true }).fill('40.00');
      page.once('dialog', dialog => dialog.accept());
      await page.getByRole('button', { name: 'Issue invoice' }).click();
      await page.getByRole('heading', { name: 'Invoice details' }).waitFor();
      await page.getByLabel('Payment amount (NGN)').fill('10.00');
      page.once('dialog', dialog => dialog.accept());
      await page.getByRole('button', { name: 'Record payment' }).click();
      await page.getByText(/Outstanding: NGN 30.00/).waitFor();
      // A confirmed payment followed by a failed refresh must not look unsaved.
      await page.route('**/api/workspace/invoices/*', route => route.request().method() === 'GET' ? route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({error:'Unavailable'}) }) : route.continue());
      await page.getByLabel('Payment amount (NGN)').fill('1.00');
      page.once('dialog', dialog => dialog.accept());
      await page.getByRole('button', { name: 'Record payment' }).click();
      await page.getByText(/Payment was recorded, but the balance could not refresh/).waitFor();
      await page.unroute('**/api/workspace/invoices/*');
      await page.getByRole('button', { name: 'View invoice' }).click();
      await page.getByText(/Outstanding: NGN 29.00/).waitFor();
      await page.getByRole('link', { name: 'Support tickets', exact: true }).click();
      await page.getByRole('heading', { name: 'Support tickets', exact: true }).waitFor();
      await checkLayout();
      await page.getByLabel('Customer').selectOption({ label: 'Synthetic Lead' });
      await page.getByLabel('Subject', { exact: true }).fill('Synthetic request');
      await page.getByRole('button', { name: 'Add record' }).click();
      await page.getByText('Synthetic request', { exact: true }).waitFor();
      await page.getByRole('link', { name: 'Invoice estimator', exact: true }).click();
      await page.getByLabel('Description').fill('Synthetic design');
      await page.getByLabel('Quantity').fill('3');
      await page.getByLabel('Unit price').fill('12.50');
      await page.getByLabel(/Tax rate/).fill('750');
      await page.getByRole('button', { name: /calculate estimate/i }).click();
      await page.getByText('NGN 40.31').waitFor();
      await page.getByRole('button', { name: /add line item/i }).click();
      assert.equal(await page.locator('fieldset').count(), 2);
      assert.equal(await page.getByText('NGN 40.31').count(), 0, 'editing invalidates the old estimate');
      await page.getByRole('button', { name: 'Remove item 2' }).click();
      assert.equal(await page.locator('fieldset').count(), 1);
      assert.equal(await page.getByRole('button', { name: 'Remove item 1' }).isDisabled(), true);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      assert.equal(overflow, false, `unexpected horizontal overflow at ${viewport.width}px`);
      console.log(`Browser workflow passed at ${viewport.width}×${viewport.height}`);
    } catch (error) {
      console.error(`::error::Browser workflow failed at ${viewport.width}px: ${String(error).replaceAll('\n', '%0A')}. Requests: ${events.join(' | ')} URL: ${page.url()} Body: ${(await page.locator('body').innerText()).slice(0, 1500).replaceAll('\n', '%0A')}`);
      throw error;
    } finally { await page.close(); }
    } finally {
      await vite.close();
      await new Promise<void>((resolve, reject) => api.close((error) => error ? reject(error) : resolve()));
      db.close();
    }
  }
} finally {
  await browser?.close();
}
