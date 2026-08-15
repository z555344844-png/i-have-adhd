/**
 * The payment reference.
 *
 * It is the only thing that survives the round trip through the gateway: the
 * webhook carries a reference and an amount and nothing else, so this string
 * is how a payment finds its booking.
 *
 * Requirements it has to satisfy at once:
 *   - unguessable, so nobody can confirm someone else's booking by guessing
 *   - unique, so two payments never collide on one appointment
 *   - short enough for HyperPay's `merchantTransactionId` (255 chars, but
 *     acquirer statements truncate far earlier)
 *   - free of customer data, since it appears on bank statements and in
 *     gateway-side reports
 */

const PREFIX = "SSP";

export function newPaymentReference(now: Date = new Date()): string {
  // A date segment makes support and reconciliation far easier — "which day
  // was this?" is the first question asked about any payment.
  const day = now.toISOString().slice(0, 10).replace(/-/g, "");

  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  const random = Array.from(bytes, (byte) => byte.toString(36).padStart(2, "0"))
    .join("")
    .slice(0, 14)
    .toUpperCase();

  return `${PREFIX}-${day}-${random}`;
}

const PATTERN = /^SSP-\d{8}-[0-9A-Z]{10,20}$/;

/**
 * Validate a reference arriving from outside — a webhook, a return URL.
 *
 * Rejecting the malformed ones early keeps anything odd from reaching an Odoo
 * query, and makes an obviously forged reference cheap to discard.
 */
export function isValidPaymentReference(value: unknown): value is string {
  return typeof value === "string" && PATTERN.test(value);
}
