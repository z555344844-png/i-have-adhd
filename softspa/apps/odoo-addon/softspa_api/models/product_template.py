from odoo import api, fields, models
from odoo.exceptions import ValidationError


class ProductTemplate(models.Model):
    """A bookable service or package."""

    _inherit = "product.template"

    x_softspa_published = fields.Boolean(
        string="Published online",
        default=False,
        help="Offer this service for online booking.",
    )

    x_softspa_slug = fields.Char(
        string="URL slug",
        help=(
            "Stable URL segment. Arabic is fine and preferred — "
            "'حمام-مغربي' ranks better for Arabic searches than a "
            "transliteration. Leave empty to derive one from the name."
        ),
    )

    x_softspa_appointment_type_id = fields.Many2one(
        comodel_name="appointment.type",
        string="Appointment type",
        help=(
            "Where this service's duration, resources and working hours come "
            "from. The website reads availability from here, so a service "
            "without one cannot be booked online."
        ),
    )

    @api.constrains("x_softspa_published", "x_softspa_appointment_type_id", "type")
    def _check_bookable(self):
        """A published service that cannot be booked is worse than a hidden one.

        Without this, a service appears on the website with a price and a
        Book button that fails at the last step — after the customer has
        entered their details.
        """
        for product in self:
            if not product.x_softspa_published:
                continue
            if product.type != "service":
                raise ValidationError(
                    f"'{product.name}' is published online but is not a service "
                    "product. Only services can be booked."
                )
            if not product.x_softspa_appointment_type_id:
                raise ValidationError(
                    f"'{product.name}' is published online but has no appointment "
                    "type, so the website cannot offer any times for it."
                )


class ProductProduct(models.Model):
    _inherit = "product.product"

    def _softspa_price_halalas(self, company, partner=None, quantity=1):
        """The authoritative price, in integer halalas.

        Called inside the booking transaction. Goes through the pricelist
        engine rather than reading list_price, so branch pricelists and
        promotions apply exactly as they would at the till.

        Halalas because the platform compares prices as integers. A float
        comparison across a JSON boundary rejects bookings over a
        difference of 0.000000001 that does not exist.
        """
        self.ensure_one()
        pricelist = company.partner_id.property_product_pricelist or self.env[
            "product.pricelist"
        ].search(
            ["|", ("company_id", "=", company.id), ("company_id", "=", False)],
            order="company_id desc, sequence, id",
            limit=1,
        )

        if pricelist:
            price = pricelist._get_product_price(self, quantity, partner)
        else:
            price = self.list_price

        # Round half away from zero, the way accounting expects, rather than
        # Python's banker's rounding.
        return int(price * 100 + (0.5 if price >= 0 else -0.5))
