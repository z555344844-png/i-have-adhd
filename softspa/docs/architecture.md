# Soft Spa Platform — Architecture Proposal

> هدوء حقيقي — Genuine Calm
>
> Status: **approved**. The four blocking questions are answered — see
> [§9 Decisions](#9-decisions). Build proceeds module by module.

---

## 1. Guiding principle

**Odoo is the system of record. The platform is a channel, not a database.**

Every price, service, package, duration, branch, slot, booking, invoice, coupon
and loyalty balance is read from Odoo at request time. The platform's own
database stores only things Odoo has no opinion about: web sessions, in-flight
booking drafts, idempotency keys, webhook receipts, outbound message queue,
chat transcripts, and marketing consent.

Concretely, this means:

- No `services` table. No `prices` table. No `branches` table.
- Caching is allowed, but only as a **short-TTL read-through cache** (30–60s for
  availability, 5–10 min for catalogue) that is invalidated on Odoo webhook and
  never consulted for a write decision. Money is never computed from cache —
  the final amount is re-read from Odoo immediately before payment.
- Adding a fourth branch means creating it in Odoo and flipping its "published
  online" flag. No deploy, no code change, no config edit.

---

## 2. System context

```
                    ┌─────────────────────────────────────┐
                    │        ODOO (source of truth)       │
                    │  services · packages · pricelists   │
                    │  appointments · invoices (ZATCA)    │
                    │  partners · loyalty · coupons       │
                    └──────────────┬──────────────────────┘
                                   │ JSON-RPC (call_kw)
                                   │ + softspa_api addon (atomic ops)
                                   │ + webhooks (Odoo → platform)
                                   │
┌──────────┐   HTTPS   ┌───────────┴───────────┐   ┌─────────────────────┐
│  Web     ├──────────▶│                       ├──▶│ Payment gateway     │
│ (Next.js)│           │      API service      │   │ (HyperPay)          │
└──────────┘           │      (NestJS)         │◀──┤ webhook             │
                       │                       │   └─────────────────────┘
┌──────────┐  webhook  │  ┌─────────────────┐  │   ┌─────────────────────┐
│ WhatsApp ├──────────▶│  │ jobs (BullMQ)   │  ├──▶│ WhatsApp provider   │
│ inbound  │◀──────────┤  │ reminders       │  │   │ (Meta Cloud API)    │
└──────────┘   send    │  │ receipts        │  │   └─────────────────────┘
                       │  │ daily report    │  │   ┌─────────────────────┐
                       │  │ outbox retry    │  ├──▶│ Anthropic API       │
                       │  └─────────────────┘  │   │ concierge · report  │
                       └───────┬───────────────┘   │ gift-card copy      │
                               │                   └─────────────────────┘
                    ┌──────────┴──────────┐
                    │ Postgres  ·  Redis  │  ← platform-only state
                    │ (no catalogue data) │
                    └─────────────────────┘
```

### Booking + payment flow (the critical path)

```
 customer                web              api                odoo            gateway         whatsapp
    │                     │                │                  │                 │               │
    │ pick branch ───────▶│ GET branches ─▶│ read_group ─────▶│                 │               │
    │ pick service ──────▶│                │ product.product ▶│                 │               │
    │ pick slot ─────────▶│                │ get_slots ──────▶│ (live, no cache)│               │
    │ confirm ───────────▶│ POST /bookings │                  │                 │               │
    │                     │                │ ① upsert partner▶│                 │               │
    │                     │                │ ② HOLD slot ────▶│ draft event     │               │
    │                     │                │ ③ re-read price ▶│                 │               │
    │                     │                │ ④ create intent ─────────────────▶ │               │
    │◀──── redirect / Apple Pay sheet ─────┼──────────────────┼─────────────────│               │
    │                     │                │◀── webhook: paid ─────────────────│                │
    │                     │                │ ⑤ CONFIRM appt ─▶│ calendar.event  │               │
    │                     │                │ ⑥ post invoice ─▶│ account.move    │               │
    │                     │                │                  │ l10n_sa_edi ▶ ZATCA             │
    │                     │                │ ⑦ award points ─▶│ loyalty.card    │               │
    │                     │                │ ⑧ enqueue receipt ───────────────────────────────▶ │
    │◀──────────────────── confirmation page + invoice PDF ───┤                 │               │
```

**Failure handling.** Steps ①–⑧ are a saga with an outbox, not a transaction.
Every step is idempotent and keyed by a client-supplied `Idempotency-Key`.
If ⑤ fails after payment succeeded, the booking lands in a `needs_attention`
queue visible to branch staff and the customer gets "we've received your
payment, our team is confirming" — never a silent loss. If payment fails or
expires, the hold from ② is released by a reaper job. Slot holds have a
10-minute TTL so a dropped checkout cannot block a chair indefinitely.

---

## 3. Tech stack

| Layer         | Choice                                                                            | Why                                                                                                                                     |
| ------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Monorepo      | pnpm workspaces + Turborepo                                                       | One language across web/api/agents; shared types with Odoo mapping in one place                                                         |
| Web           | Next.js 15 (App Router), TypeScript                                               | SSR/ISR is required for the SEO deliverable; RSC keeps Odoo calls server-side so credentials never reach the browser                    |
| Styling       | Tailwind CSS + shadcn/ui, logical properties                                      | RTL/LTR from one stylesheet via `ms-`/`me-`/`start`/`end` — no mirrored CSS file                                                        |
| i18n          | next-intl, `/[locale]/…` routes, `dir` on `<html>`                                | Real URLs per locale (`/ar/...`, `/en/...`) → hreflang + separate indexing                                                              |
| Fonts         | Vazirmatn (brand font), self-hosted, subset                                       | Matches brand guide; covers Arabic + Latin in one family                                                                                |
| API           | NestJS on Fastify                                                                 | Webhooks, queues, cron, agent tools and RBAC need a real server; Nest's module/DI structure keeps the eight modules genuinely separable |
| DB            | PostgreSQL 16 + Prisma                                                            | Platform-only state; `pgcrypto` for field-level encryption                                                                              |
| Queue/cache   | Redis + BullMQ                                                                    | Reminders, receipts, report schedule, outbox retry, rate limiting, slot holds                                                           |
| Odoo client   | Hand-rolled typed JSON-RPC client (`packages/odoo`)                               | Existing npm Odoo clients are untyped and unmaintained; this is the highest-risk surface and deserves our own tests                     |
| Odoo addon    | `softspa_api` (Python, thin)                                                      | One authenticated endpoint per atomic operation instead of 6 chatty RPCs with race windows                                              |
| Payments      | `PaymentGateway` interface; **HyperPay** default adapter                          | Chosen by Soft Spa. Mada, cards, Apple Pay, STC Pay via COPYandPAY. Moyasar/Tap/PayTabs adapters drop in behind the same interface      |
| WhatsApp      | `MessagingProvider` interface; **Meta Cloud API** default                         | Direct = no per-message markup, full template control, media send for gift cards. Unifonic adapter if a local BSP is required           |
| AI            | Anthropic API — `claude-sonnet-5` (chat), `claude-opus-5` (reports), tool use     | Concierge, daily report, gift-card copy                                                                                                 |
| Gift-card art | Brand-locked SVG template (Satori + resvg) + AI copy + AI background              | Brand-safe by construction; a raw text-to-image model cannot be trusted to keep the palette and logo right                              |
| Auth          | Phone-first OTP over WhatsApp/SMS, JWT + rotating refresh                         | KSA norm; the phone number is also the WhatsApp identity and the Odoo `res.partner` key                                                 |
| Observability | pino → OpenTelemetry, Sentry, `/healthz` `/readyz`                                | Odoo outages must be visible before customers notice                                                                                    |
| Tests         | Vitest (unit/contract), Playwright (e2e ar+en), docker-compose Odoo (integration) | Booking/payment/invoice flows are the required automated coverage                                                                       |
| CI/CD         | GitHub Actions → Docker images → target host                                      | Lint, typecheck, unit, contract, e2e on every PR                                                                                        |

### Why not put everything in Next.js?

Reminders, the daily report, WhatsApp inbound, gateway webhooks, and the
concierge agent all need a long-lived process with a queue. Serverless route
handlers can technically do it with external cron, but the operational story
(retries, dead letters, backoff against Odoo rate limits) gets worse. One
Next.js app for the storefront + one NestJS service for everything stateful is
the smaller total system.

---

## 4. Odoo modelling

| Concept           | Odoo model                                                                         | Notes                                                                                                                                                                           |
| ----------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Branch            | `res.company` (+ `resource.calendar` for hours)                                    | Company-per-branch gives per-branch invoice sequences and per-branch ZATCA EGS device registration, which ZATCA requires anyway. Also makes "classify invoices by branch" free. |
| Service / package | `product.template` (`type=service`), `detailed_type`, custom `x_softspa_published` | Packages = products with a `sale.order` template or a bundle; both are just products to the platform                                                                            |
| Price             | `product.pricelist` per company                                                    | Per-branch pricing without duplicating catalogue                                                                                                                                |
| Duration          | `appointment.type.appointment_duration`                                            | Drives slot generation                                                                                                                                                          |
| Availability      | `appointment.type` + `appointment.resource` (rooms/therapists)                     | Read live via `get_appointment_slots`                                                                                                                                           |
| Booking           | `calendar.event` with `appointment_type_id`                                        | **This is the appointment record itself** — no intermediate table, per the spec                                                                                                 |
| Customer          | `res.partner` (phone as natural key)                                               | Upserted on first booking                                                                                                                                                       |
| Invoice           | `account.move` + `l10n_sa`, `l10n_sa_edi`                                          | ZATCA Phase 2 clearance/reporting handled by Odoo, not by us                                                                                                                    |
| Loyalty           | `loyalty.program` / `loyalty.card` / `loyalty.rule` / `loyalty.reward`             | Points live in Odoo so in-branch POS and web agree                                                                                                                              |
| Promo codes       | `loyalty.program` type `promotion`/`coupons`                                       | Discount logic stays in Odoo; the site only passes the code                                                                                                                     |
| Gift card         | `loyalty.program` type `gift_card` → `loyalty.card`                                | Redeemable in-branch as well as online                                                                                                                                          |

**The `softspa_api` addon** exposes a small set of `@http.route(type='json',
auth='api_key')` endpoints — `hold_slot`, `confirm_booking`, `cancel_booking`,
`catalogue`, `metrics` — each wrapping a single Odoo transaction. This removes
the race between "check availability" and "create appointment" that a pure
external-RPC integration cannot close. It also means one network round trip on
the critical path instead of six.

> Confirmed viable: Soft Spa runs **Odoo.sh**, which supports custom addons
> through its git-based deploy workflow. The addon lives in
> `apps/odoo-addon/softspa_api` in this repo and is mirrored into the Odoo.sh
> repository — see `docs/odoo-setup.md`.

---

## 5. Repository layout

```
softspa/
├─ apps/
│  ├─ web/                    Next.js 15 storefront (ar/en, SEO, booking UI, account)
│  │  ├─ app/[locale]/(marketing)/      landing + campaign pages
│  │  ├─ app/[locale]/(booking)/        branch → service → slot → confirm
│  │  ├─ app/[locale]/(account)/        history, invoices, loyalty, gifts
│  │  ├─ app/api/                       BFF proxies only (no business logic)
│  │  └─ messages/{ar,en}.json          all copy, brand-voice reviewed
│  ├─ api/                    NestJS
│  │  └─ src/modules/
│  │     ├─ catalogue/        branches, services, packages (read-through Odoo)
│  │     ├─ availability/     live slots, holds
│  │     ├─ booking/          saga orchestration, idempotency, outbox
│  │     ├─ payments/         gateway-agnostic intents + webhooks
│  │     ├─ invoicing/        Odoo invoice post + PDF delivery
│  │     ├─ loyalty/          points read/redeem via Odoo
│  │     ├─ gifting/          gift purchase, card render, delivery
│  │     ├─ messaging/        WhatsApp templates, reminders, receipts
│  │     ├─ concierge/        AI agent runtime + tools + human handoff
│  │     ├─ reporting/        daily CEO report agent
│  │     ├─ marketing/        campaigns, consent, UTM, pixels server-side
│  │     └─ admin/            RBAC ops console API
│  └─ odoo-addon/softspa_api/ Python addon (atomic endpoints + webhooks out)
├─ packages/
│  ├─ odoo/                   typed JSON-RPC client + model mappers + fixtures
│  ├─ core/                   domain types, zod schemas, money, tz, errors
│  ├─ payments/               PaymentGateway interface + moyasar/tap adapters
│  ├─ messaging/              MessagingProvider interface + cloud-api/unifonic
│  ├─ ai/                     Anthropic clients, prompts, tools, guardrails
│  ├─ i18n/                   locale config, RTL helpers, formatters (ar-SA)
│  └─ ui/                     brand tokens + shared components
├─ infra/
│  ├─ docker/                 Dockerfiles, compose (app + odoo + pg + redis)
│  ├─ terraform/              optional IaC for the chosen host
│  └─ github/                 CI workflows
├─ tests/
│  ├─ contract/               recorded Odoo + gateway + WhatsApp interactions
│  └─ e2e/                    Playwright, booking flow in ar and en
├─ docs/
│  ├─ architecture.md         this file
│  ├─ setup.md                local dev from zero
│  ├─ deployment.md           production runbook
│  ├─ operations.md           admin/ops guide for branch managers
│  └─ odoo-setup.md           what to configure in Odoo per branch
├─ .env.example
└─ README.md
```

---

## 6. Cross-cutting concerns

**Security.** TLS + HSTS, CSP with nonces, helmet defaults, zod validation on
every boundary, Redis-backed rate limits (per IP, per phone, per endpoint),
strict CORS, CSRF on cookie flows, argon2 for any secret at rest, AES-GCM
field-level encryption for phone numbers and customer notes, signed webhook
verification for both gateway and WhatsApp, full audit log of admin actions,
and RBAC scoped per branch so a Riyadh manager cannot read Madinah data.
Odoo API credentials live only in the API service and are per-environment.

**PDPL.** Saudi Personal Data Protection Law: explicit marketing consent
captured with timestamp and source, per-channel opt-out honoured before every
send, data-subject export/delete endpoints, and data residency in-Kingdom or
Bahrain depending on the answer to Q4.

**Money.** All amounts are integer halalas in `SAR`, never floats. Displayed
amounts are formatted with `Intl.NumberFormat('ar-SA')` / `('en-SA')`. The
authoritative total always comes from Odoo.

**Time.** Everything stored UTC, everything displayed `Asia/Riyadh`. Slot
arithmetic happens in Odoo, not in JS, to avoid two sources of truth about
what "10:00" means at a branch.

**SEO.** Per-locale routes with `hreflang` (`ar-SA`, `en-SA`, `x-default`),
JSON-LD `DaySpa` + `Service` + `Offer` + `BreadcrumbList` per branch and
service, generated `sitemap.xml` per locale from the live Odoo catalogue,
clean URLs (`/ar/الرياض/الخدمات/حمام-مغربي` with proper slugs), OG images
rendered from brand templates, and Core Web Vitals budgets enforced in CI.

---

## 7. Build order

Each module ends with tests green, docs updated, a commit, and a stop for your
confirmation before the next one starts.

| #   | Module            | Deliverable                                                                                              |
| --- | ----------------- | -------------------------------------------------------------------------------------------------------- |
| 0   | Foundation        | Monorepo, tooling, CI, `.env.example`, brand tokens, docker-compose with a real Odoo for dev             |
| 1   | Website shell     | Bilingual RTL/LTR app, brand system, SEO scaffolding, security headers, analytics + consent              |
| 2   | Odoo + booking    | `packages/odoo`, `softspa_api` addon, catalogue, live availability, booking saga → real Odoo appointment |
| 3   | Payments          | Gateway interface, Moyasar adapter, Mada/card/Apple Pay/wallet/pay-on-arrival, webhooks, refunds         |
| 4   | Invoicing         | Odoo invoice posting, ZATCA via `l10n_sa_edi`, customer PDF, per-branch classification                   |
| 5   | Account + loyalty | Profile, history, invoices, points earn/redeem against Odoo loyalty                                      |
| 6   | WhatsApp + gifts  | Provider abstraction, receipts, confirmations, reminders, AI gift card + delivery                        |
| 7   | Concierge agent   | Multilingual agent on web chat + WhatsApp, Odoo-backed tools, human escalation                           |
| 8   | Report agent      | Scheduled per-branch daily CEO report (bookings, revenue, occupancy, top services)                       |
| 9   | Hardening         | Load test, pen-test checklist, runbooks, ops guide, handover                                             |

---

## 8. Assumptions

If any of these is wrong, tell me and I'll adjust before it costs rework.

1. **Odoo 17 or 18 Enterprise**, with `appointment`, `sale`, `account`,
   `loyalty`, `l10n_sa`, `l10n_sa_edi` installed and a working ZATCA
   integration already onboarded (CSIDs issued per branch). We integrate with
   ZATCA _through_ Odoo and never talk to Fatoora directly.
2. **One `res.company` per branch**, sharing one database. Branch list is read
   from Odoo and filtered by a published flag.
3. Appointment slots are generated by Odoo from `appointment.type` +
   `appointment.resource` (rooms/therapists). We never compute availability.
4. Therapist selection is optional at booking; if the brand wants
   "choose your therapist", it's a resource filter, not new architecture.
5. Customers are identified by **Saudi mobile number**; email optional.
6. Currency SAR only. Prices in Odoo are **VAT-inclusive** (15%), displayed
   as-is. Confirm if they're exclusive.
7. Gift cards are Odoo `loyalty.card` records so branches can redeem them at
   the POS, not web-only codes.
8. Loyalty points accrue on **paid** bookings, at a rate configured in Odoo,
   and are reversed on refund.
9. The daily CEO report goes out at **08:00 Asia/Riyadh** over WhatsApp +
   email, in Arabic, using the existing Soft Spa report template.
10. Brand system is the published Soft Spa guide: Primary Green `#5F7361`,
    Sage `#BCC5BB`, Tan `#D5BA8D`, Charcoal `#6A737B`, font Vazirmatn,
    tagline "هدوء حقيقي — Genuine Calm".
11. Arabic is the **default locale**; English is the switch.
12. The platform lives in `softspa/` inside this repo to avoid colliding with
    the existing `i-have-adhd` plugin project at the root. Easy to extract
    into its own repo whenever you want.
13. Anthropic API for all AI features, billed to a Soft Spa account.
14. No POS replacement, no HR/staff scheduling UI, no native mobile app in
    this scope — the site is a responsive PWA-capable web app.

---

## 9. Decisions

| Question            | Decision                  | Consequence                                                                                                                                                                                 |
| ------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Odoo hosting        | **Odoo.sh, v17/18**       | The `softspa_api` addon is viable. Booking is atomic. Addon ships through the Odoo.sh git workflow (`odoo-addon/` is a deploy artifact, not a runtime dependency of our services).          |
| Payment gateway     | **HyperPay**              | Default adapter is HyperPay COPYandPAY / Server-to-Server, with Mada, Visa/Mastercard, Apple Pay and STC Pay brands. Still behind `PaymentGateway`, so Moyasar/Tap remain one adapter away. |
| WhatsApp            | **Meta Cloud API direct** | We own the WABA, templates and media upload. Needs Meta Business verification and template approval lead time — see the risk below.                                                         |
| Hosting / residency | **In-Kingdom required**   | Platform tier (web, api, Postgres, Redis, object storage, logs) deploys to a Saudi region. Fully containerized so the specific provider stays a deploy-time choice.                         |

### Decision consequences worth acting on now

**Residency vs. Odoo.sh — a real gap, not a technicality.**
Odoo.sh hosts on Odoo's own infrastructure and does not currently offer a
Saudi region. Because Odoo is the system of record for customers, bookings and
invoices, choosing Odoo.sh means **the authoritative copy of customer personal
data lives outside the Kingdom**, regardless of where we host our tier. Our
in-Kingdom deployment reduces but does not eliminate that exposure.

I'm building to the decision as given, with the platform tier in-Kingdom and
data minimisation everywhere I control it: no PII in logs, encrypted phone
numbers at rest, no analytics PII leaving the region, and no customer data
copied to third-party SaaS. But the residency question needs a real answer
from whoever owns PDPL compliance at Soft Spa. The options, in order of how
much they cost:

1. Confirm PDPL cross-border transfer approval for the Odoo.sh region and
   record it. Cheapest, and often sufficient.
2. Ask Odoo for a regional commitment in the Odoo.sh contract.
3. Move Odoo to self-hosted in-Kingdom. Full residency, most operational work.

Nothing in this architecture blocks option 3 later — the platform talks to
Odoo over a URL.

**HyperPay onboarding is the long pole.** Merchant onboarding, Mada
certification and Apple Pay merchant-ID registration take longer than the
integration does. The payments module ships against HyperPay's sandbox and a
recorded-contract test suite so it is testable before credentials arrive.

**WhatsApp templates need approval.** Every proactive message (receipt,
confirmation, reminder, gift card) is a pre-approved template in Arabic and
English. I'll submit the template catalogue early in module 6 so approval time
overlaps with the build.

### Still useful, not blocking

Read-only Odoo staging credentials. With those I build module 2 against the
real schema instead of fixtures, which removes most of the integration risk
in this project.
