"""Transactional JSON endpoints for the Soft Spa web platform.

Error contract
--------------
Business outcomes are raised as ``UserError`` with a ``SOFTSPA_*`` marker in
the message. The TypeScript client maps those markers to typed errors and
shows the customer a message in their own language, so the marker itself is
never displayed. Anything without a marker is an incident.

    SOFTSPA_UNAUTHORIZED      bad or missing API key
    SOFTSPA_NOT_FOUND         branch, service or booking does not exist
    SOFTSPA_SLOT_UNAVAILABLE  the time was taken between browsing and booking
    SOFTSPA_HOLD_EXPIRED      the customer took too long
    SOFTSPA_PRICE_CHANGED     the price moved while they were deciding
    SOFTSPA_DUPLICATE         same idempotency key, different request
    SOFTSPA_AMOUNT_MISMATCH   the gateway captured a different amount
"""

import logging
import secrets
from datetime import datetime, timedelta

import pytz

from odoo import fields, http
from odoo.exceptions import UserError
from odoo.http import request

from ..models.calendar_event import PAYMENT_HOLD_MINUTES
from ..utils import constant_time_equals, mask_phone, normalize_saudi_phone

_logger = logging.getLogger(__name__)

RIYADH = pytz.timezone("Asia/Riyadh")
MAX_SLOT_WINDOW_DAYS = 62


def _require_key():
    """Authenticate the caller.

    The key travels in a header, not a query string: Odoo logs full request
    URLs, so a secret in the query string ends up in the server log and in
    every proxy in between.
    """
    expected = (
        request.env["ir.config_parameter"].sudo().get_param("softspa_api.key", default="")
    )
    supplied = request.httprequest.headers.get("X-SoftSpa-Key", "")

    if not expected:
        _logger.error("softspa_api.key is not configured; refusing all API calls")
        raise UserError("SOFTSPA_UNAUTHORIZED api key not configured")

    if not constant_time_equals(expected, supplied):
        _logger.warning(
            "Rejected Soft Spa API call from %s", request.httprequest.remote_addr
        )
        raise UserError("SOFTSPA_UNAUTHORIZED bad api key")


def _branch(branch_id):
    company = request.env["res.company"].sudo().browse(int(branch_id)).exists()
    if not company or not company.x_softspa_published:
        raise UserError(f"SOFTSPA_NOT_FOUND branch {branch_id}")
    return company


def _service(service_id, company):
    product = request.env["product.product"].sudo().browse(int(service_id)).exists()
    if not product or not product.x_softspa_published:
        raise UserError(f"SOFTSPA_NOT_FOUND service {service_id}")

    # A product scoped to another branch must not be bookable here, however
    # the caller got hold of its id.
    if product.company_id and product.company_id != company:
        raise UserError(f"SOFTSPA_NOT_FOUND service {service_id} at branch {company.id}")

    if not product.x_softspa_appointment_type_id:
        raise UserError(f"SOFTSPA_NOT_FOUND appointment type for service {service_id}")

    return product


def _parse_utc(value, field):
    """Parse an ISO-8601 UTC instant from the platform into a naive UTC datetime.

    Odoo stores naive datetimes that are always UTC. Storing anything else
    here is the three-hour booking bug.
    """
    if not isinstance(value, str):
        raise UserError(f"SOFTSPA_NOT_FOUND missing {field}")

    text = value.strip().replace("Z", "+00:00")
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError as exc:
        raise UserError(f"SOFTSPA_NOT_FOUND unparseable {field}: {value}") from exc

    if parsed.tzinfo is None:
        return parsed
    return parsed.astimezone(pytz.UTC).replace(tzinfo=None)


class SoftSpaApi(http.Controller):
    # ------------------------------------------------------------------
    # Read
    # ------------------------------------------------------------------

    @http.route(
        "/softspa/api/v1/slots",
        type="json",
        auth="public",
        methods=["POST"],
        csrf=False,
    )
    def slots(self, branch_id=None, service_id=None, from_date=None, to_date=None, **_):
        """Bookable times for a service at a branch.

        Odoo's own ``_get_appointment_slots`` returns a nested
        month/week/day structure built for rendering its website widget.
        Flattening it here means a change to an Odoo QWeb template cannot
        break our booking page.
        """
        _require_key()
        company = _branch(branch_id)
        product = _service(service_id, company)
        appointment_type = product.x_softspa_appointment_type_id

        start_date = fields.Date.from_string(from_date)
        end_date = fields.Date.from_string(to_date)
        if not start_date or not end_date or end_date < start_date:
            raise UserError("SOFTSPA_NOT_FOUND invalid date range")

        # Bound the window. An unbounded range makes Odoo generate slots for
        # years, which is a cheap way for anyone to exhaust a worker.
        if (end_date - start_date).days > MAX_SLOT_WINDOW_DAYS:
            end_date = start_date + timedelta(days=MAX_SLOT_WINDOW_DAYS)

        appointment_type = appointment_type.with_company(company).with_context(
            allowed_company_ids=[company.id],
            lang=request.env.user.lang or "en_US",
        )

        raw_slots = appointment_type._get_appointment_slots(
            timezone="Asia/Riyadh",
            filter_users=None,
            filter_resources=None,
            asked_capacity=1,
        )

        return {"slots": self._flatten_slots(raw_slots, start_date, end_date)}

    def _flatten_slots(self, raw_slots, start_date, end_date):
        """Walk Odoo's month → week → day → slot structure into a flat list."""
        flat = []

        for month in raw_slots or []:
            for week in month.get("weeks", []):
                for day in week:
                    if not day.get("slots"):
                        continue
                    for slot in day["slots"]:
                        entry = self._slot_entry(slot, start_date, end_date)
                        if entry:
                            flat.append(entry)

        flat.sort(key=lambda item: item["start"])
        return flat

    def _slot_entry(self, slot, start_date, end_date):
        # Odoo hands back a localised datetime for display and a UTC one for
        # storage. We want UTC; the platform localises for the customer.
        start = slot.get("datetime") or slot.get("start")
        if not start:
            return None

        if isinstance(start, str):
            start = fields.Datetime.from_string(start)

        if start.tzinfo is not None:
            start = start.astimezone(pytz.UTC).replace(tzinfo=None)

        local_date = pytz.UTC.localize(start).astimezone(RIYADH).date()
        if local_date < start_date or local_date > end_date:
            return None

        duration_hours = slot.get("duration") or 1.0
        stop = start + timedelta(hours=float(duration_hours))

        resource_ids = slot.get("available_resource_ids") or slot.get("resource_ids") or []
        if hasattr(resource_ids, "ids"):
            resource_ids = resource_ids.ids

        return {
            "start": fields.Datetime.to_string(start),
            "end": fields.Datetime.to_string(stop),
            "resource_ids": list(resource_ids),
            "remaining": int(slot.get("available_capacity") or 1),
        }

    # ------------------------------------------------------------------
    # Write
    # ------------------------------------------------------------------

    @http.route(
        "/softspa/api/v1/hold_slot",
        type="json",
        auth="public",
        methods=["POST"],
        csrf=False,
    )
    def hold_slot(
        self,
        branch_id=None,
        service_id=None,
        start=None,
        idempotency_key=None,
        resource_ids=None,
        **_,
    ):
        """Reserve a slot for a few minutes.

        The hold is a real ``calendar.event`` in the ``held`` state, so
        Odoo's own availability calculation excludes it and reception cannot
        book a walk-in into the same chair. It lapses on its own via cron.
        """
        _require_key()

        if not idempotency_key:
            raise UserError("SOFTSPA_NOT_FOUND missing idempotency_key")

        company = _branch(branch_id)
        product = _service(service_id, company)
        appointment_type = product.x_softspa_appointment_type_id
        starts_at = _parse_utc(start, "start")

        Event = request.env["calendar.event"].sudo()

        # Replaying the same key returns the same hold. A customer who
        # double-taps must not consume two slots.
        existing = Event.search(
            [("x_softspa_idempotency_key", "=", idempotency_key)], limit=1
        )
        if existing:
            if not existing._softspa_hold_is_live():
                raise UserError("SOFTSPA_HOLD_EXPIRED")
            return self._hold_payload(existing, product, company)

        duration_hours = appointment_type.appointment_duration or 1.0
        stop_at = starts_at + timedelta(hours=float(duration_hours))

        # Lock the resource rows for the rest of this transaction. This is
        # what actually closes the double-booking window: a concurrent
        # request blocks here until we commit or roll back, rather than
        # reading the same "free" answer we just read.
        resources = self._lock_resources(appointment_type, resource_ids)

        if not self._is_free(appointment_type, resources, starts_at, stop_at):
            raise UserError("SOFTSPA_SLOT_UNAVAILABLE")

        event = Event.with_company(company).create(
            {
                "name": f"{product.name} — held",
                "start": fields.Datetime.to_string(starts_at),
                "stop": fields.Datetime.to_string(stop_at),
                "duration": float(duration_hours),
                "appointment_type_id": appointment_type.id,
                "appointment_resource_ids": [(6, 0, resources.ids)] if resources else False,
                "x_softspa_idempotency_key": idempotency_key,
                "x_softspa_status": "held",
                "x_softspa_hold_expires_at": Event._softspa_hold_deadline(),
                "show_as": "busy",
            }
        )

        return self._hold_payload(event, product, company)

    def _hold_payload(self, event, product, company):
        price_halalas = product._softspa_price_halalas(company)
        return {
            # The token is the event id plus a secret nonce, so a caller
            # cannot enumerate other customers' holds by guessing ids.
            "hold_token": self._token_for(event),
            "expires_at": fields.Datetime.to_string(event.x_softspa_hold_expires_at),
            "price": price_halalas / 100.0,
            "currency": company.currency_id.name or "SAR",
            "duration_minutes": int(round(event.duration * 60)),
        }

    def _token_for(self, event):
        if not event.x_softspa_hold_token:
            # Random, not derived from the id: a sequential token would let
            # anyone enumerate and release other customers' holds.
            event.x_softspa_hold_token = f"hold_{secrets.token_urlsafe(18)}"
        return event.x_softspa_hold_token

    def _lock_resources(self, appointment_type, resource_ids):
        resources = appointment_type.resource_ids
        if resource_ids:
            requested = resources.filtered(lambda r: r.id in set(resource_ids))
            if requested:
                resources = requested

        if resources:
            # SELECT ... FOR UPDATE. Held until this transaction ends.
            request.env.cr.execute(
                "SELECT id FROM appointment_resource WHERE id IN %s FOR UPDATE",
                (tuple(resources.ids),),
            )

        return resources

    def _is_free(self, appointment_type, resources, starts_at, stop_at):
        """Overlap check, run while holding the resource lock."""
        domain = [
            ("start", "<", fields.Datetime.to_string(stop_at)),
            ("stop", ">", fields.Datetime.to_string(starts_at)),
            ("x_softspa_status", "not in", ["cancelled", "no_show"]),
        ]

        if resources:
            domain.append(("appointment_resource_ids", "in", resources.ids))
        else:
            domain.append(("appointment_type_id", "=", appointment_type.id))

        overlapping = request.env["calendar.event"].sudo().search_count(domain)

        if not resources:
            # No resources configured: fall back to the type's own capacity.
            capacity = appointment_type.max_bookings if hasattr(
                appointment_type, "max_bookings"
            ) else 1
            return overlapping < max(int(capacity or 1), 1)

        return overlapping < len(resources)

    @http.route(
        "/softspa/api/v1/confirm_booking",
        type="json",
        auth="public",
        methods=["POST"],
        csrf=False,
    )
    def confirm_booking(
        self,
        hold_token=None,
        idempotency_key=None,
        customer=None,
        quoted_price_halalas=None,
        payment_method="on_arrival",
        payment_reference=None,
        notes=None,
        source=None,
        campaign=None,
        **_,
    ):
        """Turn a hold into a confirmed appointment, in one transaction.

        Upsert the customer, re-read the price, verify it matches what was
        quoted, promote the held event, and stamp the reference. Either all
        of it happens or none of it does.
        """
        _require_key()

        Event = request.env["calendar.event"].sudo()
        event = Event.search([("x_softspa_hold_token", "=", hold_token)], limit=1)

        if not event:
            raise UserError(f"SOFTSPA_NOT_FOUND hold {hold_token}")

        # Replay: same key, already confirmed. Return the booking rather than
        # creating a second one.
        if event.x_softspa_status in ("confirmed", "pending_payment"):
            if event.x_softspa_idempotency_key != idempotency_key:
                raise UserError("SOFTSPA_DUPLICATE hold already used")
            return self._booking_payload(event)

        if not event._softspa_hold_is_live():
            raise UserError("SOFTSPA_HOLD_EXPIRED")

        company = event.company_id or request.env.company
        product = self._product_for_event(event)

        # Re-read the price inside the transaction. A price edited while the
        # customer was choosing a time must not be locked in by a stale page.
        actual_halalas = product._softspa_price_halalas(company)
        if quoted_price_halalas is not None and int(quoted_price_halalas) != actual_halalas:
            raise UserError(
                f"SOFTSPA_PRICE_CHANGED {quoted_price_halalas} -> {actual_halalas}"
            )

        partner = self._upsert_partner(customer or {}, company)

        event.write(
            {
                "name": f"{product.name} — {partner.name}",
                "partner_ids": [(4, partner.id)],
                "x_softspa_status": (
                    "confirmed" if payment_method == "on_arrival" else "pending_payment"
                ),
                "x_softspa_reference": Event._softspa_next_reference(),
                "x_softspa_idempotency_key": idempotency_key
                or event.x_softspa_idempotency_key,
                "x_softspa_hold_expires_at": False,
                # The hold is spent; clearing it stops the token being replayed.
                "x_softspa_hold_token": False,
                "x_softspa_source": source,
                "x_softspa_campaign": campaign,
                "description": notes or False,
            }
        )

        _logger.info(
            "Confirmed Soft Spa booking %s for %s at branch %s",
            event.x_softspa_reference,
            mask_phone(partner.phone or ""),
            company.id,
        )

        return self._booking_payload(event, price_halalas=actual_halalas)

    def _product_for_event(self, event):
        product = (
            request.env["product.product"]
            .sudo()
            .search(
                [("x_softspa_appointment_type_id", "=", event.appointment_type_id.id)],
                limit=1,
            )
        )
        if not product:
            raise UserError(
                f"SOFTSPA_NOT_FOUND no product for appointment type "
                f"{event.appointment_type_id.id}"
            )
        return product

    def _upsert_partner(self, customer, company):
        """Find or create the customer, keyed on the normalised phone number.

        The phone number is the identity across the website, Odoo and
        WhatsApp. Matching on anything else — or on an unnormalised
        number — creates a duplicate partner, which then carries its own
        loyalty balance and booking history.
        """
        phone = normalize_saudi_phone(customer.get("phone"))
        if not phone:
            raise UserError("SOFTSPA_NOT_FOUND invalid customer phone")

        Partner = request.env["res.partner"].sudo()
        # Stored in E.164 with the plus, which is what Odoo and WhatsApp
        # templates both expect for display.
        e164 = f"+{phone}"

        partner = Partner.search(
            ["|", ("phone", "=", e164), ("mobile", "=", e164)], limit=1
        )

        lang = "ar_001" if customer.get("lang") == "ar" else "en_US"
        values = {
            "name": (customer.get("name") or "").strip() or e164,
            "phone": e164,
            "mobile": e164,
            "lang": lang,
        }
        if customer.get("email"):
            values["email"] = customer["email"]

        if partner:
            # Never overwrite a name reception has corrected with whatever
            # was typed into a web form.
            if partner.name and partner.name != e164:
                values.pop("name", None)
            partner.write(values)
            return partner

        values["company_id"] = False  # Shared across branches.
        return Partner.create(values)

    def _booking_payload(self, event, price_halalas=None):
        if price_halalas is None:
            product = self._product_for_event(event)
            price_halalas = product._softspa_price_halalas(
                event.company_id or request.env.company
            )

        partner = event.partner_ids[:1]
        return {
            "event_id": event.id,
            "reference": event.x_softspa_reference,
            "start": fields.Datetime.to_string(event.start),
            "stop": fields.Datetime.to_string(event.stop),
            "status": event.x_softspa_status,
            "price": price_halalas / 100.0,
            "currency": (event.company_id or request.env.company).currency_id.name or "SAR",
            "partner_id": partner.id if partner else False,
            "invoice_id": None,
        }

    @http.route(
        "/softspa/api/v1/release_hold",
        type="json",
        auth="public",
        methods=["POST"],
        csrf=False,
    )
    def release_hold(self, hold_token=None, **_):
        _require_key()
        event = (
            request.env["calendar.event"]
            .sudo()
            .search([("x_softspa_hold_token", "=", hold_token)], limit=1)
        )
        # Releasing a hold that already lapsed is a no-op, not an error —
        # the caller's intent is satisfied either way.
        if event and event._softspa_is_held():
            event.unlink()
        return {"released": True}

    @http.route(
        "/softspa/api/v1/attach_payment",
        type="json",
        auth="public",
        methods=["POST"],
        csrf=False,
    )
    def attach_payment(
        self,
        hold_token=None,
        payment_reference=None,
        gateway=None,
        customer=None,
        quoted_price_halalas=None,
        notes=None,
        source=None,
        campaign=None,
        **_,
    ):
        """Bind a payment attempt to a held slot, before the customer pays.

        Everything needed to complete the booking is written now, while we
        still have the customer's details in hand. When the gateway's webhook
        arrives it carries only a payment reference and an amount — so if the
        details were not already stored, a successful payment would have
        nowhere to go.

        The hold is extended to cover the payment window. Releasing the chair
        while someone is on their bank's 3-D Secure page would be taking it
        away from a customer actively paying for it.
        """
        _require_key()

        if not payment_reference:
            raise UserError("SOFTSPA_NOT_FOUND missing payment_reference")

        Event = request.env["calendar.event"].sudo()
        event = Event.search([("x_softspa_hold_token", "=", hold_token)], limit=1)

        if not event:
            raise UserError(f"SOFTSPA_NOT_FOUND hold {hold_token}")
        if not event._softspa_hold_is_live():
            raise UserError("SOFTSPA_HOLD_EXPIRED")

        company = event.company_id or request.env.company
        product = self._product_for_event(event)

        # Re-read the price before sending the customer to the gateway. This
        # is the number they are about to be charged.
        actual_halalas = product._softspa_price_halalas(company)
        if quoted_price_halalas is not None and int(quoted_price_halalas) != actual_halalas:
            raise UserError(
                f"SOFTSPA_PRICE_CHANGED {quoted_price_halalas} -> {actual_halalas}"
            )

        partner = self._upsert_partner(customer or {}, company)

        event.write(
            {
                "name": f"{product.name} — {partner.name}",
                "partner_ids": [(4, partner.id)],
                "x_softspa_status": "pending_payment",
                "x_softspa_payment_reference": payment_reference,
                "x_softspa_payment_gateway": gateway or False,
                "x_softspa_expected_halalas": actual_halalas,
                "x_softspa_hold_expires_at": Event._softspa_hold_deadline(
                    PAYMENT_HOLD_MINUTES
                ),
                "x_softspa_source": source,
                "x_softspa_campaign": campaign,
                "description": notes or False,
            }
        )

        return {
            "payment_reference": payment_reference,
            "expected_halalas": actual_halalas,
            "expires_at": fields.Datetime.to_string(event.x_softspa_hold_expires_at),
        }

    @http.route(
        "/softspa/api/v1/confirm_paid",
        type="json",
        auth="public",
        methods=["POST"],
        csrf=False,
    )
    def confirm_paid(
        self,
        payment_reference=None,
        paid_halalas=None,
        payment_method=None,
        gateway_payment_id=None,
        **_,
    ):
        """Complete a booking that has been paid for.

        Called from the gateway webhook and from the customer's return trip,
        whichever arrives first — neither is reliable alone. Replaying it is
        safe: an already-confirmed booking is returned unchanged.
        """
        _require_key()

        Event = request.env["calendar.event"].sudo()
        event = Event.search(
            [("x_softspa_payment_reference", "=", payment_reference)], limit=1
        )

        if not event:
            raise UserError(f"SOFTSPA_NOT_FOUND payment {payment_reference}")

        # Replay. The webhook and the redirect routinely both arrive.
        if event.x_softspa_status in ("confirmed", "attended"):
            return self._booking_payload(event)

        expected = event.x_softspa_expected_halalas or 0
        paid = int(paid_halalas or 0)

        if expected and paid != expected:
            # Money moved, but not the amount we expected. Never silently
            # accept it and never silently reject it: a person has to look,
            # because either the customer was overcharged or the treatment
            # is underpaid.
            event.write(
                {
                    "x_softspa_status": "needs_attention",
                    "x_softspa_paid_halalas": paid,
                }
            )
            _logger.error(
                "Payment amount mismatch on %s: expected %s, captured %s",
                payment_reference,
                expected,
                paid,
            )
            raise UserError(f"SOFTSPA_AMOUNT_MISMATCH expected {expected} got {paid}")

        event.write(
            {
                "x_softspa_status": "confirmed",
                "x_softspa_paid_halalas": paid,
                "x_softspa_reference": event.x_softspa_reference
                or Event._softspa_next_reference(),
                "x_softspa_hold_expires_at": False,
                "x_softspa_hold_token": False,
            }
        )

        _logger.info(
            "Confirmed paid Soft Spa booking %s (%s, %s halalas)",
            event.x_softspa_reference,
            payment_method or "unknown method",
            paid,
        )

        return self._booking_payload(event, price_halalas=paid or expected)

    @http.route(
        "/softspa/api/v1/cancel_booking",
        type="json",
        auth="public",
        methods=["POST"],
        csrf=False,
    )
    def cancel_booking(self, reference=None, reason=None, **_):
        _require_key()
        event = (
            request.env["calendar.event"]
            .sudo()
            .search([("x_softspa_reference", "=", reference)], limit=1)
        )
        if not event:
            raise UserError(f"SOFTSPA_NOT_FOUND booking {reference}")

        # Cancel rather than delete: the appointment happened as a commercial
        # event even if the treatment did not, and the invoice and any
        # loyalty movement need something to point at.
        event.write(
            {
                "x_softspa_status": "cancelled",
                "description": f"{event.description or ''}\nCancelled: {reason or 'no reason given'}".strip(),
            }
        )
        return {"cancelled": True, "reference": reference}
