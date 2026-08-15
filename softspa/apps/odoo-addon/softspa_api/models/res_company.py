from odoo import api, fields, models
from odoo.exceptions import ValidationError

from ..utils import slugify


class ResCompany(models.Model):
    """A Soft Spa branch.

    Branches are companies rather than a custom model, because ZATCA
    registers e-invoicing devices per branch and Odoo's invoice sequences,
    pricelists and appointment resources are all already company-scoped.
    A custom "branch" model would mean reimplementing all of that.
    """

    _inherit = "res.company"

    x_softspa_published = fields.Boolean(
        string="Published online",
        default=False,
        help=(
            "Show this branch on the website and allow online booking. "
            "Untick for a branch that is opening soon: it is still listed "
            "as 'opening soon' but cannot be booked."
        ),
    )

    x_softspa_slug = fields.Char(
        string="URL slug",
        help=(
            "Stable URL segment, e.g. 'riyadh-plus'. Set this once and do not "
            "change it — the website derives one from the name if it is empty, "
            "but a slug that changes breaks every link already shared."
        ),
    )

    _sql_constraints = [
        (
            "softspa_slug_unique",
            "UNIQUE(x_softspa_slug)",
            "Two branches cannot share a URL slug.",
        ),
    ]

    @api.constrains("x_softspa_published", "x_softspa_slug")
    def _check_published_branch_is_addressable(self):
        for company in self:
            if company.x_softspa_published and not (
                company.x_softspa_slug or slugify(company.name)
            ):
                raise ValidationError(
                    "A published branch needs a URL slug, and one could not be "
                    "derived from its name. Set the URL slug field."
                )

    @api.model
    def _softspa_published_branches(self):
        return self.sudo().search([("x_softspa_published", "=", True)])
