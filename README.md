# Hizaki Ops

Hizaki Ops is a planned independent CRM/ERP for the customer lifecycle and business operations. This repository currently contains **only an early domain foundation**, not a usable CRM/ERP: there is no frontend, API, database, authentication, tenant isolation or deployment yet. Do not use it for real business or financial data.

## Current work

- Exact integer minor-unit invoice calculations with explicitly supported currencies (NGN, USD, EUR and GBP), subtotal-level tax rounding and payment-balance validation.
- Unit tests and initial CI checks. These pure calculations are not transactional payment processing and do not establish tax or accounting compliance.
- [Proposed architecture and phased roadmap](docs/architecture.md).

## Development

Prerequisites: Node.js 22 or later and npm. No paid services or credentials are needed for this foundation.

```sh
npm ci
npm run typecheck
npm test
npm run build
npm audit --audit-level=high
```

The build writes JavaScript and type declarations to `dist/`; it does not start an application. Tests use synthetic values. No database, migrations, seeds or environment variables exist yet. Deployment and backup procedures will be added when the application and persistence exist. If installation fails, check the Node/npm versions and npm registry access, then retry `npm ci`.

## Roadmap and limitations

Organization setup, secure authentication, authorization, tenant isolation, audit logs, CRM, engagements, invoices, payments, support, contracts, responsive UI, browser tests, deployment and restore testing all remain to be built. See the architecture document for sequencing and safety requirements. Optional future external accounts could support hosting, managed database, private document storage, email or AI features; none are needed now.

## License

Not selected yet. No open-source license is implied. Third-party dependencies have their own licenses.
