{
    "name": "Soft Spa Web API",
    "summary": "Transactional booking endpoints for the Soft Spa web platform",
    "description": """
Exposes a small, authenticated JSON API that the Soft Spa website and
WhatsApp agent use to read availability and create appointments.

Why this addon exists
---------------------
Everything here could in principle be done from outside over execute_kw.
It is not, for one reason: **atomicity**.

Checking availability and creating the appointment as two separate RPCs
leaves a window in which another customer — or a walk-in being booked at
reception — takes the same slot. At a spa the consequence is two people
arriving for one therapist. Doing both inside a single Odoo transaction,
with a row lock on the resource, closes that window entirely.

The same transaction re-reads the price, so a price edited while a customer
was choosing a time cannot be locked in by a stale page, and records an
idempotency key, so a double-submitted form produces one booking.

Odoo remains the source of truth. This addon adds no storage of its own
beyond a few fields on models Odoo already owns.
""",
    "version": "17.0.1.0.0",
    "category": "Services/Appointment",
    "author": "Soft Spa",
    "website": "https://softspa.sa",
    "license": "LGPL-3",
    "depends": [
        "base",
        "appointment",
        "calendar",
        "product",
        "sale",
        "contacts",
    ],
    # No new models, so no access rules: every field added here is on a model
    # Odoo already secures.
    "data": [
        "data/ir_config_parameter.xml",
        "data/ir_cron.xml",
        "views/res_company_views.xml",
        "views/product_template_views.xml",
        "views/calendar_event_views.xml",
    ],
    "installable": True,
    "application": False,
    "auto_install": False,
}
