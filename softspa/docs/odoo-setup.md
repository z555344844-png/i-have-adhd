# Odoo setup

What has to exist in Odoo before the website can read a catalogue or take a
booking. Follow it in order — later steps depend on earlier ones.

> **Read this first.** The platform holds no catalogue of its own. Everything
> below is not "configuration to mirror on the website" — it _is_ the website's
> content. Publishing a service in Odoo publishes it online; changing a price
> in Odoo changes it online on the next page load. There is nowhere else to
> change it.

---

## 1. Required modules

Install these from Apps, in this order:

| Module                     | Technical name | Why                                                         |
| -------------------------- | -------------- | ----------------------------------------------------------- |
| Appointments               | `appointment`  | Slots, durations, resources — the whole availability engine |
| Calendar                   | `calendar`     | Appointments are `calendar.event` records                   |
| Sales                      | `sale`         | Products, pricelists                                        |
| Invoicing                  | `account`      | Invoices (module 4)                                         |
| Saudi Arabia — Accounting  | `l10n_sa`      | Saudi chart of accounts, 15% VAT                            |
| Saudi Arabia — E-invoicing | `l10n_sa_edi`  | ZATCA / Fatoora (module 4)                                  |
| Loyalty                    | `loyalty`      | Points, coupons, gift cards (modules 5–6)                   |
| **Soft Spa Web API**       | `softspa_api`  | This repo's addon                                           |

`softspa_api` lives in `apps/odoo-addon/` here and is deployed through the
Odoo.sh git workflow — see [deployment.md](deployment.md).

---

## 2. Multi-company: one company per branch

Settings → Users & Companies → Companies.

Create one company per branch. Not a custom "branch" field, not a tag —
a company. ZATCA registers e-invoicing devices per branch, and Odoo's invoice
sequences, pricelists and appointment resources are all already
company-scoped. Anything else means reimplementing that.

For each branch set:

| Field                                   | Notes                                                                       |
| --------------------------------------- | --------------------------------------------------------------------------- |
| Name                                    | Bilingual — set it once in English, then switch language and set the Arabic |
| Street, City                            | Shown on the website and in the map link                                    |
| Phone                                   | Shown as the "call us" link                                                 |
| Currency                                | SAR                                                                         |
| **Soft Spa Website → Published online** | Tick to make it bookable                                                    |
| **Soft Spa Website → URL slug**         | e.g. `riyadh-plus`. Set once; changing it breaks shared links               |

**A branch that has not opened yet:** create it and leave _Published online_
unticked. The website lists it as "opening soon" but offers no booking, and
it is excluded from the structured data sent to Google — telling search
engines a location is open when it is not earns a penalty.

### Coordinates

The map link comes from the company's **partner** record, not the company:
Contacts → the company's contact → Geolocation → latitude and longitude.

Leave them at 0.0 if you don't have them. The website treats 0,0 as "not set"
and hides the map link, because 0,0 is a point in the Atlantic and a wrong pin
is worse than no pin.

---

## 3. Bilingual content

Settings → Translations → Languages → activate **Arabic (`ar_001`)** alongside
English.

> If your database has `ar_SA` installed instead, set `languages` on the Odoo
> client in `packages/odoo` to match. A mismatch is quiet: Odoo falls back to
> the source term, so the Arabic site shows English service names and it looks
> like missing translations rather than a misconfiguration.

To translate a field: open the record, click the language selector next to the
field, and fill in both. Do this for every branch name, service name, service
description and product category.

Anything left untranslated falls back to the other language on the website
rather than rendering empty — visible, and fixable, rather than a blank card.

---

## 4. Appointment types

Appointments → Configuration → Appointment Types. One per bookable service.

| Field             | Notes                                                             |
| ----------------- | ----------------------------------------------------------------- |
| Name              | Bilingual                                                         |
| **Duration**      | **In hours.** 1.5 means ninety minutes, not one and a half        |
| Schedule based on | _Resources_ for rooms and equipment, _Users_ for named therapists |
| Resources         | The rooms, beds or therapists that can deliver it                 |
| Availability      | Working hours per branch                                          |
| Company           | The branch                                                        |

The duration field is the one people get wrong. Odoo stores it as a float
number of hours; entering `90` there gives a ninety-**hour** appointment.

### Resources

Appointments → Configuration → Resources. One per room, bed or therapist.
Capacity is how many customers that resource serves at once — normally 1.

Resource count is what the platform's availability and its double-booking
lock are both based on, so it has to reflect physical reality. Two massage
rooms means two resources, not one resource with capacity 2, unless one
therapist genuinely treats two people at once.

---

## 5. Services and packages

Sales → Products → Products. One per bookable treatment.

| Field                                   | Value                                                                                        |
| --------------------------------------- | -------------------------------------------------------------------------------------------- |
| Product Type                            | **Service**                                                                                  |
| Sales Price                             | The VAT-inclusive price                                                                      |
| Product Category                        | Used as the label on the website card                                                        |
| Company                                 | Leave **empty** for a service offered at every branch; set it to pin a service to one branch |
| **Soft Spa Website → Published online** | Tick to list it                                                                              |
| **Soft Spa Website → Appointment type** | Required — this is where duration and availability come from                                 |
| **Soft Spa Website → URL slug**         | Arabic preferred: `حمام-مغربي` outranks a transliteration for Arabic searches                |

A published service with no appointment type is blocked by a constraint. That
is deliberate: without one the website has no times to offer, so the customer
would reach the last step of booking and fail there.

### Packages

A package is a product whose **category name contains** "باقة", "باقات",
"package" or "bundle". That is the whole convention — the website reads the
category to decide whether to badge it as a package.

Create a category called `الباقات / Packages` and put them in it.

### Prices per branch

Sales → Products → Pricelists. Create one per branch that charges differently,
set its Company, and add the price rules.

The website resolves prices through the pricelist engine, so whatever a branch
charges at the till is what the website quotes. Nothing is copied.

**The price is re-read at the moment of booking.** If someone edits a price
while a customer has the page open, the booking is rejected with "the price
has changed" rather than honouring the stale one.

---

## 6. The API key

Settings → Technical → System Parameters → `softspa_api.key`.

The addon creates this parameter **empty**, and refuses every API call while
it is unset — a freshly installed addon is closed rather than open with a
default anyone could read in the source.

Generate a key and set it to the same value as `ODOO_ADDON_KEY` in the
platform's environment:

```bash
openssl rand -hex 32
```

Rotating it: set the new value in Odoo and in the platform's environment
within the same maintenance window. There is no overlap period — booking
fails in between.

---

## 7. The integration user

Settings → Users & Companies → Users → New.

- Name: `Website Integration`, login `integration@softspa.sa`
- **Allowed Companies: every branch.** A missing branch is invisible to the
  website with no error
- Access rights: Sales / _User: all documents_, Invoicing / _Billing_,
  Appointments / _User_, Contacts / _User_

Then log in as that user → My Profile → Account Security → **New API Key**.
Copy it immediately; Odoo shows it once. That is `ODOO_API_KEY`.

Use a dedicated user, not a person's account. A departing employee should not
be able to break online booking.

---

## 8. Check it

With `.env` filled in:

```bash
pnpm --filter @softspa/web dev
```

Then, in order:

1. `/ar/branches` lists every published branch, with the unpublished one
   marked "opening soon".
2. `/ar/services` lists published services with prices from the pricelist and
   durations from the appointment types.
3. `/ar/book` offers branches, then services, then real times.
4. Complete a pay-on-arrival booking, and confirm the appointment appears in
   Odoo's Calendar with a `SS-…` reference and status _Confirmed_.

### When something is missing

| Symptom                         | Cause                                                                      |
| ------------------------------- | -------------------------------------------------------------------------- |
| A branch is absent              | Not published, or the integration user has no access to that company       |
| A service is absent             | Not published, no appointment type, or pinned to a different company       |
| Prices look wrong               | The branch pricelist is missing a rule, or is not scoped to that company   |
| Arabic shows English text       | `ar_001` not installed, or the field is untranslated                       |
| No times offered                | The appointment type has no resources, or no working hours for that branch |
| Every call returns unauthorised | `softspa_api.key` is unset, or differs from `ODOO_ADDON_KEY`               |
| Durations look absurd           | Duration entered in minutes; Odoo wants hours                              |

---

## 9. Operating notes

**Held slots.** A customer part-way through checkout holds their slot for ten
minutes. Held slots appear in the branch calendar and are excluded from
availability, so reception cannot double-book the chair. A cron releases
abandoned holds every five minutes — a slot is free again within fifteen
minutes at worst.

**Bookings needing attention.** Calendar → _Soft Spa: needs attention_ lists
bookings where a customer paid but the appointment could not be completed
automatically. Each one is real money against a booking that may not exist.
Work this queue daily; it should normally be empty.

**Editing a web booking.** Do it in Odoo. There is no separate web booking
record to keep in step — the appointment reception sees _is_ the booking.
