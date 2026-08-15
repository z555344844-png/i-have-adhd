<div align="center">

# Soft Spa — Booking & Automation Platform

**هدوء حقيقي — Genuine Calm**

Bilingual booking, payments, invoicing, loyalty, WhatsApp automation and AI
agents for Soft Spa, built on Odoo as the single source of truth.

</div>

---

## The one rule

**Odoo owns the data. This platform is a channel.**

Services, packages, prices, durations, availability, bookings, invoices,
coupons and loyalty points are read from Odoo at request time and written back
to Odoo. There is no `services` table, no `prices` table, no `branches` table
in this repo, and there never will be.

Adding a branch means creating it in Odoo and publishing it. No deploy.

If you are about to add a column that duplicates something Odoo already knows,
stop — that field belongs in Odoo.

---

## Status

| #   | Module                                                 | State   |
| --- | ------------------------------------------------------ | ------- |
| 0   | Foundation — monorepo, brand system, config, dev stack | ✅ done |
| 1   | Website — bilingual RTL/LTR shell, SEO, security       | ✅ done |
| 2   | Odoo integration & booking                             | ✅ done |
| 3   | Payments (HyperPay)                                    | ✅ done |
| 4   | Invoicing (ZATCA via Odoo)                             | ⬜ next |
| 5   | Account & loyalty                                      | ⬜      |
| 6   | WhatsApp & AI gift cards                               | ⬜      |
| 7   | Multilingual concierge agent                           | ⬜      |
| 8   | Daily management report agent                          | ⬜      |
| 9   | Hardening & handover                                   | ⬜      |

Architecture and the decisions behind it: [`docs/architecture.md`](docs/architecture.md).

---

## Quick start

Requires Node 22+, pnpm 10+, and Docker.

```bash
cp .env.example .env      # then fill in the blanks — see docs/setup.md
pnpm install
docker compose -f infra/docker/docker-compose.yml up -d
pnpm test
```

The dev stack brings up Postgres (platform), Redis, and a real Odoo 17 at
<http://localhost:8069>. Seeding Odoo with branches and services is covered in
[`docs/odoo-setup.md`](docs/odoo-setup.md).

You can run the full test suite before any credentials exist — nothing in
module 0 or 1 requires live Odoo, HyperPay or WhatsApp access.

---

## Layout

```
apps/
  web/           Next.js storefront — bilingual, SEO, booking UI, account
  api/           NestJS — webhooks, queues, agents, Odoo orchestration
  odoo-addon/    softspa_api — atomic booking endpoints, deployed to Odoo.sh
packages/
  core/          Domain types, money, phone, time, slugs, errors   ← tested
  config/        Env schema, validated at boot                     ← tested
  ui/            Brand tokens, contrast-checked                    ← tested
  odoo/          Typed Odoo JSON-RPC client + addon client         ← tested
  payments/      PaymentGateway interface + HyperPay adapter       ← tested
  messaging/     MessagingProvider + WhatsApp Cloud API adapter    (module 6)
  ai/            Anthropic clients, agent tools, guardrails        (module 7)
infra/           Docker, deployment, CI
docs/            Architecture, setup, deployment, operations
tests/           Contract and end-to-end suites
```

---

## Commands

| Command          | What it does                                                      |
| ---------------- | ----------------------------------------------------------------- |
| `pnpm dev`       | Run every app in watch mode                                       |
| `pnpm test`      | Unit and contract tests across the workspace                      |
| `pnpm test:e2e`  | Builds and boots the app, then asserts CSP, headers, RTL/LTR, SEO |
| `pnpm typecheck` | Strict TypeScript across the workspace                            |
| `pnpm lint`      | ESLint                                                            |
| `pnpm format`    | Prettier, write                                                   |

---

## Conventions worth knowing before you commit

**Money is integer halalas.** Never a float, never a string. `packages/core`
has the arithmetic and the VAT split; use it. A float in a VAT calculation
becomes a ZATCA problem.

**Time is UTC on the wire, Asia/Riyadh on the screen.** Odoo returns naive
datetime strings that are always UTC — run them through
`odooDatetimeToIso()`, never `new Date()` directly. Slot arithmetic belongs to
Odoo, not to us.

**Phone numbers are the customer identity.** One normaliser,
`normalizeSaudiPhone()`, used everywhere. Two spellings of one number means
two loyalty balances and a reminder sent to nobody.

**Never log a phone number, a full name, or an amount tied to a person.**
`maskPhone()` exists for this. PDPL is not optional.

**Money never comes from the browser.** A form can carry a price for display,
but the amount charged is always re-read from Odoo server-side, and the amount
captured is always compared against it. A gateway is authoritative about what
it took, never about what was owed.

**Colours come from `@softspa/ui`.** A hex code anywhere else is a bug — the
brand has to look the same on the website, the invoice, and the gift card.

**Arabic is the default locale**, English is the switch. Layout uses CSS
logical properties so one stylesheet serves both directions.

---

## Ownership

All code and data belong to Soft Spa. No customer data is copied to any
third-party SaaS beyond the payment gateway and WhatsApp provider required to
deliver the service.
