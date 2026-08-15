# Setup

Getting a working development environment from nothing, and where each
credential comes from.

## Prerequisites

| Tool   | Version | Notes                                  |
| ------ | ------- | -------------------------------------- |
| Node   | 22+     | `.nvmrc` pins it                       |
| pnpm   | 10+     | `corepack enable`                      |
| Docker | 24+     | For the local Postgres, Redis and Odoo |

## 1. Install and boot

```bash
cd softspa
cp .env.example .env
pnpm install
docker compose -f infra/docker/docker-compose.yml up -d
```

Wait for Odoo's first boot — it initialises its own database and takes a
minute or two. Then visit <http://localhost:8069>.

## 2. Fill in `.env`

The platform validates every variable at boot and refuses to start on a bad
one, listing all problems at once. You do **not** need every credential to run
the test suite — modules 0 and 1 are fully testable with placeholders.

### Generate the local-only secrets

```bash
echo "JWT_SECRET=$(openssl rand -hex 32)"
echo "ODOO_ADDON_KEY=$(openssl rand -hex 32)"
echo "ODOO_WEBHOOK_SECRET=$(openssl rand -hex 32)"
echo "ENCRYPTION_KEY=$(openssl rand -base64 32)"
```

`ENCRYPTION_KEY` must decode to exactly 32 bytes — the config layer checks.

### Odoo

`ODOO_URL`, `ODOO_DB`, `ODOO_USERNAME`, `ODOO_API_KEY`.

Create a dedicated integration user in Odoo rather than reusing a person's
account — a departing employee should not be able to break bookings.

1. Odoo → Settings → Users & Companies → Users → New.
2. Name it `Website Integration`, email `integration@softspa.sa`.
3. Give it access to all branch companies, and the Appointments, Sales,
   Invoicing and Loyalty groups.
4. Log in as that user → avatar → My Profile → Account Security → New API Key.
5. Copy the key immediately — Odoo shows it once.

For local development against the Docker Odoo:

```
ODOO_URL=http://localhost:8069
ODOO_DB=softspa
ODOO_USERNAME=admin
ODOO_API_KEY=<generate one in the local instance>
```

### HyperPay

`HYPERPAY_ACCESS_TOKEN`, `HYPERPAY_ENTITY_ID_CARD`, `HYPERPAY_ENTITY_ID_MADA`,
`HYPERPAY_ENTITY_ID_APPLEPAY`, `HYPERPAY_ENTITY_ID_STCPAY`,
`HYPERPAY_WEBHOOK_SECRET`.

From the HyperPay merchant portal, under Administration → Channels.

**Mada requires its own entity ID.** It is a separate rail, not a brand within
the card entity, and routing a Mada card through the card entity is declined
at the acquirer with a message that does not say why. This is the single most
common HyperPay mistake in Saudi Arabia.

Apple Pay needs a third entity plus a merchant identity certificate registered
with Apple against the production domain — that registration is tied to the
exact domain, so it has to be redone if the domain changes.

Sandbox host is `https://eu-test.oppwa.com`; production is `https://oppwa.com`.
The config layer refuses to boot in production while the test host is set.

**The notification key** (`HYPERPAY_WEBHOOK_SECRET`) is under Administration →
Webhooks. HyperPay **encrypts** its notifications rather than signing them, so
this key is what authenticates them — it is the only thing between the webhook
endpoint and anyone who wants a free treatment. It must be exactly 32 bytes as
64 hex characters; the config layer rejects any other length at boot, because
a wrong one fails every notification with an opaque decryption error.

Point the webhook at `https://<your-domain>/api/payments/webhook`.

**Before credentials arrive:** leave the HyperPay variables unset. Outside
production the platform falls back to an in-memory gateway so the whole
booking and payment flow can be walked through — merchant onboarding and Mada
certification take considerably longer than the integration does. That fake
refuses to construct in production.

### WhatsApp Cloud API

`WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_BUSINESS_ACCOUNT_ID`,
`WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`.

1. Meta Business Manager → Business Settings → Accounts → WhatsApp Accounts.
2. Add the Soft Spa number and complete business verification.
3. Meta for Developers → your app → WhatsApp → API Setup for the phone number
   ID and WABA ID.
4. Create a **System User** with a long-lived token — the 24-hour token on the
   setup screen is for testing only and will silently expire in production.
5. `WHATSAPP_APP_SECRET` is under App Settings → Basic.
6. `WHATSAPP_VERIFY_TOKEN` is a value you invent; Meta echoes it back during
   the webhook handshake.

Proactive messages require **pre-approved templates** in both Arabic and
English. Submit them early — approval is measured in days, not minutes.

### Anthropic

`ANTHROPIC_API_KEY` from <https://console.anthropic.com>. Powers the concierge
agent, the daily report, and gift-card copy.

## 3. Verify

```bash
pnpm typecheck
pnpm test
```

Everything should be green before you write a line of feature code.

## 4. Seed Odoo

Local Odoo starts empty. [`docs/odoo-setup.md`](odoo-setup.md) covers
installing the required modules and creating the branch companies, services
and appointment types the platform reads.

## Troubleshooting

**`Invalid environment configuration`** — the message lists every offending
variable and why. It is never a partial list.

**Odoo unreachable on first boot** — it initialises its database on first
start. `docker compose logs -f odoo` until you see the HTTP service listening.

**`ENCRYPTION_KEY: must be 32 bytes, base64-encoded`** — you probably used
`openssl rand -hex 32`, which produces 64 characters decoding to 32 bytes of
_hex text_, not 32 raw bytes. Use `openssl rand -base64 32`.

**Tests pass locally, fail in CI** — CI runs with `NODE_ENV=test` and a fixed
`TZ=UTC`. If a test depends on the machine's timezone, it is testing the wrong
thing; use the helpers in `@softspa/core`.
