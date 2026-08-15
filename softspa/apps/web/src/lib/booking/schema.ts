import { isValidSaudiPhone, normalizeSaudiPhone } from "@softspa/core";
import { z } from "zod";

/**
 * Validation for the booking form.
 *
 * Runs on the server, on data that arrives from a browser. Every field is
 * treated as hostile: the customer-visible fields end up on an Odoo record
 * and in a WhatsApp message, and the ids end up in a database query.
 */
/**
 * Control characters, stripped from anything a customer types. These fields
 * end up in a WhatsApp message and an Odoo log line, where an embedded
 * newline can forge a line that looks like it came from us.
 */
// eslint-disable-next-line no-control-regex -- stripping them is the point
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/g;

export const bookingFormSchema = z.object({
  branchId: z.coerce.number().int().positive(),
  serviceId: z.coerce.number().int().positive(),
  /** UTC ISO instant for the chosen slot. */
  startsAt: z.string().datetime(),

  name: z
    .string()
    .trim()
    .min(2, "nameRequired")
    .max(120)
    // Strip anything that could forge a line in a WhatsApp message or an
    // Odoo log. Names legitimately contain Arabic, Latin, spaces and hyphens.
    .transform((value) => value.replace(CONTROL_CHARS, "")),

  phone: z.string().trim().refine(isValidSaudiPhone, "phoneInvalid").transform(normalizeSaudiPhone),

  email: z
    .union([z.string().trim().email(), z.literal("")])
    .optional()
    .transform((value) => (value ? value : undefined)),

  notes: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .transform((value) => (value ? value.replace(CONTROL_CHARS, " ").slice(0, 1000) : undefined)),

  marketingConsent: z
    .union([z.literal("on"), z.literal("true"), z.literal(""), z.undefined(), z.boolean()])
    .transform((value) => value === "on" || value === "true" || value === true),

  /** What the customer was shown. The addon rejects a mismatch. */
  quotedPriceHalalas: z.coerce.number().int().nonnegative(),

  /**
   * How they want to pay. Only ever the customer's *choice* — the amount and
   * the outcome come from the gateway, never from this form.
   */
  paymentMethod: z.enum(["on_arrival", "mada", "card", "apple_pay"]).default("on_arrival"),

  /** First-touch attribution, carried from the landing page. */
  source: z.string().max(200).optional(),
  campaign: z.string().max(200).optional(),
});

export type BookingFormInput = z.input<typeof bookingFormSchema>;
export type BookingFormData = z.output<typeof bookingFormSchema>;

/** Maps a zod issue to a message key the UI already has translations for. */
export function firstErrorKey(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "nameRequired";
  const message = issue.message;
  return ["nameRequired", "phoneInvalid", "slotRequired"].includes(message)
    ? message
    : "nameRequired";
}
