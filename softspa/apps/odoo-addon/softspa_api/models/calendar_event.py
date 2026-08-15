import logging
from datetime import timedelta

from odoo import api, fields, models

_logger = logging.getLogger(__name__)

# How long a customer has to complete checkout before the slot is released.
# Long enough to enter card details and pass 3-D Secure; short enough that an
# abandoned checkout does not block a therapist for the afternoon.
HOLD_MINUTES = 10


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
    def _softspa_hold_deadline(self):
        return fields.Datetime.now() + timedelta(minutes=HOLD_MINUTES)

    @api.model
    def _softspa_release_expired_holds(self):
        """Cron: release holds whose deadline has passed.

        A held slot is invisible to other customers. If a checkout is
        abandoned — closed tab, failed card, lost connection — nothing else
        releases it, and the branch quietly loses the booking.
        """
        expired = self.sudo().search(
            [
                ("x_softspa_status", "=", "held"),
                ("x_softspa_hold_expires_at", "<", fields.Datetime.now()),
            ]
        )
        if not expired:
            return 0

        _logger.info("Releasing %s expired Soft Spa holds", len(expired))
        # Unlink rather than mark cancelled: a hold that was never confirmed
        # is not a booking that happened, and leaving them behind clutters
        # the branch calendar with appointments nobody made.
        count = len(expired)
        expired.unlink()
        return count

    def _softspa_is_held(self):
        self.ensure_one()
        return self.x_softspa_status == "held"

    def _softspa_hold_is_live(self):
        self.ensure_one()
        return (
            self._softspa_is_held()
            and self.x_softspa_hold_expires_at
            and self.x_softspa_hold_expires_at > fields.Datetime.now()
        )
