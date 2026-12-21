# Hizaki Ops

Hizaki Ops is a planned independent CRM/ERP for customer lifecycle and business operations. **This is an early foundation, not a usable CRM/ERP.** The only UI is a stateless invoice estimator; no invoices or payments are created or saved. Do not enter confidential or real customer data. There is no authentication, database, tenant isolation, user management or audit trail yet; do not deploy this as a business application.

## What works

- Responsive React invoice estimator backed by a Node/Express TypeScript API.
- Exact integer minor-unit arithmetic, explicit NGN, USD, EUR and GBP support, subtotal-level tax rounding and input validation. The API also limits body size and requests.
- Pure payment-balance validation with unit tests. This is not payment processing or tax/accounting compliance.
- [Architecture and phased roadmap](docs/architecture.md). Provider integrations and AI are not implemented.

## Local development

Prerequisites: Node.js 22 or later and npm. No external accounts, paid services, or secrets are needed.

```sh
npm ci
npm run dev
```

Open the Vite address shown in the terminal (normally http://localhost:5173). Vite proxies `/api` to the local API on port 3001; no browser call to localhost is needed in remote previews. `npm run dev:server` and `npm run dev:client` start each part separately. The estimator sends inputs to the API and does not persist them. Do not expose this development configuration to untrusted networks.

## Checks

```sh
npm run typecheck
npm test
npm run test:browser
npm run build
npm audit --audit-level=high
```

The build writes the client to `dist/client` and the API to `dist/server`. `npm start` starts **only the API**, not the built frontend. No production serving or deployment process is provided. Tests use synthetic data. Browser tests use a bundled headless Chromium binary and require its system libraries (including NSS and NSPR); install the platform Chromium runtime libraries if it cannot launch. If installation fails, check Node/npm versions and registry access, then retry `npm ci`; if ports are occupied, stop the conflicting local process.

## Limitations and roadmap

Organization setup, authentication, authorization, tenant isolation, audit logs, CRM, engagements, persistent invoices and payments, support, contracts, comprehensive browser/security tests, deployment and restore testing all remain to be built. No database, migrations, seeds, or secrets are currently used. Optional future accounts could support hosting, a managed database, private document storage, email or AI; none are needed now. Never reset or overwrite real data. See the architecture document for sequencing and safety requirements.

## License

[MIT](LICENSE). Third-party dependencies have their own licenses.
