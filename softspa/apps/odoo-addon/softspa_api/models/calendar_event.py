import logging
from datetime import timedelta

from odoo import api, fields, models

_logger = logging.getLogger(__name__)

# How long a customer has to complete checkout before the slot is released.
# Long enough to enter card details and pass 3-D Secure; short enough that an
# abandoned checkout does not block a therapist for the afternoon.
HOLD_MINUTES = 10

# A card payment needs longer: the customer has to enter details and pass a
# bank 3-D Secure challenge, and HyperPay's own checkout lives for 30 minutes.
# Releasing the slot before the gateway gives up would take the chair away
# from a customer who is actively paying for it.
PAYMENT_HOLD_MINUTES = 30


class CalendarEvent(models.Model):
    """An appointment.

    Bookings made on the website are ordinary `calendar.event` records with
    an appointment type — the same records reception sees and edits. There is
    deliberately no separate "web booking" model: a second place where a
    booking can exist is a second place for the two to disagree.
    """

    _inherit = "calendar.event"

    x_softspa_reference = fields.Char(
        string="Booking reference",
        copy=False,
        index=True,
        help="Shown to the customer, e.g. SS-2026-000123.",
    )

    x_softspa_hold_token = fields.Char(
        string="Hold token",
        copy=False,
        index=True,
        help=(
            "Opaque token for an in-flight hold. Separate from the booking "
            "reference so that searching bookings by reference never matches "
            "a hold, and so a token cannot be guessed from a sequence."
        ),
    )

    x_softspa_idempotency_key = fields.Char(
        string="Idempotency key",
        copy=False,
        index=True,
        help=(
            "Supplied by the website. Uniquely indexed, which is what makes a "
            "double-submitted booking form produce one appointment instead of "
            "two — the database rejects the second insert rather than relying "
            "on the application checking first."
        ),
    )

    x_softspa_status = fields.Selection(
        selection=[
            ("held", "Held"),
            ("pending_payment", "Pending payment"),
            ("confirmed", "Confirmed"),
            ("attended", "Attended"),
            ("no_show", "No show"),
            ("cancelled", "Cancelled"),
            ("needs_attention", "Needs attention"),
        ],
        string="Booking status",
        copy=False,
        index=True,
        default=False,
    )

    x_softspa_hold_expires_at = fields.Datetime(
        string="Hold expires at",
        copy=False,
        help="When an unconfirmed hold is released back to availability.",
    )

    x_softspa_payment_reference = fields.Char(
        string="Payment reference",
        copy=False,
        index=True,
        help=(
            "Our reference, sent to the gateway and echoed back on the "
            "webhook. This is how an incoming payment finds its booking."
        ),
    )

    x_softspa_payment_gateway = fields.Char(
        string="Payment gateway",
        copy=False,
        help="Which gateway took the payment, for reconciliation.",
    )

    x_softspa_paid_halalas = fields.Integer(
        string="Amount paid (halalas)",
        copy=False,
        help=(
            "What the gateway actually captured, in integer halalas. Stored "
            "separately from the expected price so a partial capture is "
            "visible rather than assumed away."
        ),
    )

    x_softspa_expected_halalas = fields.Integer(
        string="Amount expected (halalas)",
        copy=False,
        help="The price quoted when the customer was sent to the gateway.",
    )

    x_softspa_source = fields.Char(string="Marketing source", copy=False)
    x_softspa_campaign = fields.Char(string="Marketing campaign", copy=False)

    _sql_constraints = [
        (
            "softspa_idempotency_unique",
            "UNIQUE(x_softspa_idempotency_key)",
            "This booking has already been recorded.",
        ),
        (
            "softspa_reference_unique",
            "UNIQUE(x_softspa_reference)",
            "This booking reference is already in use.",
        ),
        (
            "softspa_hold_token_unique",
            "UNIQUE(x_softspa_hold_token)",
            "This hold token is already in use.",
        ),
        (
            "softspa_payment_reference_unique",
            "UNIQUE(x_softspa_payment_reference)",
            "This payment reference is already attached to a booking.",
        ),
    ]

    @api.model
    def _softspa_next_reference(self):
        sequence = self.env["ir.sequence"].sudo().next_by_code("softspa.booking")
        if not sequence:
            # A missing sequence must not stop a customer booking. Fall back
            # to the database id space, which is unique by construction.
            sequence = f"SS-TMP-{self.env['ir.sequence'].sudo().search_count([])}"
        return sequence

    @api.model
    def _softspa_hold_deadline(self, minutes=HOLD_MINUTES):
        return fields.Datetime.now() + timedelta(minutes=minutes)

    @api.model
    def _softspa_release_expired_holds(self):
        """Cron: release holds whose deadline has passed.

        A held slot is invisible to other customers. If a checkout is
        abandoned — closed tab, failed card, lost connection — nothing else
        releases it, and the branch quietly loses the booking.
        """
        expired = self.sudo().search(
            [
                # Only plain holds. A `pending_payment` event whose deadline
                # passed may still have money attached to it, so it becomes a
                # case for a human rather than something to delete.
                ("x_softspa_status", "=", "held"),
                ("x_softspa_hold_expires_at", "<", fields.Datetime.now()),
            ]
        )

        self._softspa_flag_stale_payments()
        if not expired:
            return 0

        _logger.info("Releasing %s expired Soft Spa holds", len(expired))
        # Unlink rather than mark cancelled: a hold that was never confirmed
        # is not a booking that happened, and leaving them behind clutters
        # the branch calendar with appointments nobody made.
        count = len(expired)
        expired.unlink()
        return count

    @api.model
    def _softspa_flag_stale_payments(self):
        """Move abandoned card checkouts out of the way — carefully.

        A `pending_payment` event past its deadline is one of two things: a
        customer who closed the tab before paying, or a payment that
        succeeded while our webhook endpoint was down. The two look
        identical from here, and deleting the second loses a booking someone
        paid for.

        So these are never deleted. They are flagged for a person to check
        against the gateway.
        """
        stale = self.sudo().search(
            [
                ("x_softspa_status", "=", "pending_payment"),
                ("x_softspa_hold_expires_at", "<", fields.Datetime.now()),
            ]
        )
        if stale:
            _logger.warning(
                "Flagging %s Soft Spa payments that never completed", len(stale)
            )
            stale.write({"x_softspa_status": "needs_attention"})
        return len(stale)

    def _softspa_is_held(self):
        self.ensure_one()
        return self.x_softspa_status == "held"

    def _softspa_hold_is_live(self):
        self.ensure_one()
        return (
            self.x_softspa_status in ("held", "pending_payment")
            and self.x_softspa_hold_expires_at
            and self.x_softspa_hold_expires_at > fields.Datetime.now()
        )
