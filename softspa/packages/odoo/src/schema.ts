import { z } from "zod";

/**
 * The contract between this codebase and the Odoo database.
 *
 * Every model, field and custom field the platform depends on is named here
 * once. `docs/odoo-setup.md` is generated from the same list, so what an
 * administrator is asked to configure and what the code reads cannot drift.
 *
 * Custom fields use the `x_softspa_` prefix. Odoo requires `x_` on studio /
 * externally-added fields, and the `softspa_` part keeps them identifiable if
 * another integration is ever added to the same database.
 */

export const MODELS = {
  company: "res.company",
  partner: "res.partner",
  product: "product.product",
  productCategory: "product.category",
  pricelist: "product.pricelist",
  appointmentType: "appointment.type",
  appointmentResource: "appointment.resource",
  event: "calendar.event",
  invoice: "account.move",
  loyaltyCard: "loyalty.card",
  loyaltyProgram: "loyalty.program",
} as const;

/** Custom fields the platform requires. See docs/odoo-setup.md. */
export const CUSTOM_FIELDS = {
  /** res.company — show this branch on the website. */
  branchPublished: "x_softspa_published",
  /** res.company — stable URL slug, independent of the display name. */
  branchSlug: "x_softspa_slug",
  /** product.product — offer this service online. */
  servicePublished: "x_softspa_published",
  /** product.product — stable URL slug. */
  serviceSlug: "x_softspa_slug",
  /** product.product — links a sellable service to its appointment type. */
  serviceAppointmentType: "x_softspa_appointment_type_id",
  /** calendar.event — the platform's booking reference, shown to the customer. */
  bookingReference: "x_softspa_reference",
  /** calendar.event — idempotency key, uniquely indexed. */
  bookingIdempotencyKey: "x_softspa_idempotency_key",
  /** calendar.event — lifecycle beyond Odoo's own attendee states. */
  bookingStatus: "x_softspa_status",
  /** calendar.event — when a temporary hold lapses. */
  bookingHoldExpiresAt: "x_softspa_hold_expires_at",
  /** calendar.event — marketing attribution, carried from the first touch. */
  bookingSource: "x_softspa_source",
  bookingCampaign: "x_softspa_campaign",
} as const;

/**
 * Odoo returns a many2one as `[id, display_name]`, or `false` when unset.
 * This is the single most common source of runtime surprises in an Odoo
 * integration, so it gets a named schema rather than an inline cast.
 */
export const many2oneSchema = z.union([z.tuple([z.number(), z.string()]), z.literal(false)]);
export type Many2One = z.infer<typeof many2oneSchema>;

export function many2oneId(value: Many2One | undefined): number | null {
  return Array.isArray(value) ? value[0] : null;
}

export function many2oneName(value: Many2One | undefined): string | null {
  return Array.isArray(value) ? value[1] : null;
}

/** Odoo returns `false` for an empty char/text field, never `null` or `""`. */
export const odooString = z
  .union([z.string(), z.literal(false), z.null()])
  .transform((value) => (typeof value === "string" ? value : ""));

export const odooNullableString = z
  .union([z.string(), z.literal(false), z.null()])
  .transform((value) => (typeof value === "string" && value !== "" ? value : null));

export const odooNullableNumber = z
  .union([z.number(), z.literal(false), z.null()])
  .transform((value) => (typeof value === "number" ? value : null));

export const odooBool = z
  .union([z.boolean(), z.literal(0), z.literal(1), z.null()])
  .transform((value) => value === true || value === 1);

// ---------------------------------------------------------------------------
// Raw record shapes, as they come off the wire.
// ---------------------------------------------------------------------------

export const rawCompanySchema = z.object({
  id: z.number(),
  name: odooString,
  street: odooString,
  city: odooString,
  phone: odooString,
  partner_id: many2oneSchema.optional(),
  [CUSTOM_FIELDS.branchPublished]: odooBool.optional().default(false),
  [CUSTOM_FIELDS.branchSlug]: odooNullableString.optional().default(null),
});
export type RawCompany = z.infer<typeof rawCompanySchema>;

export const rawPartnerGeoSchema = z.object({
  id: z.number(),
  partner_latitude: odooNullableNumber.optional().default(null),
  partner_longitude: odooNullableNumber.optional().default(null),
});

export const rawProductSchema = z.object({
  id: z.number(),
  name: odooString,
  description_sale: odooString,
  list_price: z.number(),
  categ_id: many2oneSchema.optional(),
  company_id: many2oneSchema.optional(),
  type: z.string().optional(),
  [CUSTOM_FIELDS.servicePublished]: odooBool.optional().default(false),
  [CUSTOM_FIELDS.serviceSlug]: odooNullableString.optional().default(null),
  [CUSTOM_FIELDS.serviceAppointmentType]: many2oneSchema.optional(),
});
export type RawProduct = z.infer<typeof rawProductSchema>;

export const rawAppointmentTypeSchema = z.object({
  id: z.number(),
  name: odooString,
  /** Odoo stores this as a float number of HOURS, not minutes. */
  appointment_duration: z.number(),
  resource_ids: z.array(z.number()).optional().default([]),
});
export type RawAppointmentType = z.infer<typeof rawAppointmentTypeSchema>;

/**
 * A slot as our addon returns it. Odoo's own
 * `appointment.type._get_appointment_slots` returns a deeply nested
 * month/week/day structure meant for rendering its website widget; the addon
 * flattens it, because parsing that structure from TypeScript would couple us
 * to Odoo's template internals.
 */
export const rawSlotSchema = z.object({
  start: z.string(),
  end: z.string(),
  resource_ids: z.array(z.number()).default([]),
  remaining: z.number().int().nonnegative().default(1),
});
export type RawSlot = z.infer<typeof rawSlotSchema>;

export const rawEventSchema = z.object({
  id: z.number(),
  name: odooString,
  start: z.string(),
  stop: z.string(),
  duration: z.number().optional(),
  [CUSTOM_FIELDS.bookingReference]: odooNullableString.optional().default(null),
  [CUSTOM_FIELDS.bookingStatus]: odooNullableString.optional().default(null),
  appointment_type_id: many2oneSchema.optional(),
  partner_ids: z.array(z.number()).optional().default([]),
});
export type RawEvent = z.infer<typeof rawEventSchema>;
