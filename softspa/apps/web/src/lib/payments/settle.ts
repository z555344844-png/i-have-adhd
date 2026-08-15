import "server-only";

import { type AppError, toAppError } from "@softspa/core";
import { type PaymentResult, amountsMatch } from "@softspa/payments";
import { getAddonClient } from "@/lib/booking/client";

/**
 * Turn a payment outcome into a confirmed booking.
 *
 * Called from two places that race each other: the gateway's webhook and the
 * customer's return trip from the gateway. Neither is reliable alone — the
 * redirect is lost when the customer closes the tab, the webhook is lost when
 * our endpoint is briefly down — so whichever arrives first wins and the
 * second is a no-op. The addon's `confirm_paid` is idempotent for exactly
 * this reason.
 */

export type SettlementOutcome =
  | { kind: "confirmed"; reference: string }
  | { kind: "pending" }
  | { kind: "failed"; code: string }
  /** Money moved but the booking could not be completed. A human must look. */
  | { kind: "needs_attention"; code: string };

export async function settlePayment(
  payment: PaymentResult,
  expectedHalalas?: number,
): Promise<SettlementOutcome> {
  const addon = getAddonClient();
  if (!addon) {
    return { kind: "needs_attention", code: "ODOO_UNAVAILABLE" };
  }

  if (payment.status === "pending") {
    return { kind: "pending" };
  }

  if (payment.status === "failed" || payment.status === "cancelled") {
    return { kind: "failed", code: payment.gatewayCode || "PAYMENT_FAILED" };
  }

  if (payment.status !== "paid") {
    // "unknown" reaches here. The money may or may not have moved, so it is
    // never treated as either — a person checks it against the gateway.
    return { kind: "needs_attention", code: payment.gatewayCode || "PAYMENT_UNKNOWN" };
  }

  if (!payment.reference) {
    return { kind: "needs_attention", code: "PAYMENT_UNREFERENCED" };
  }

  // Verify the amount before confirming. The gateway is authoritative about
  // what it captured, never about what was owed.
  if (expectedHalalas !== undefined && !amountsMatch(expectedHalalas, payment.amountHalalas)) {
    return { kind: "needs_attention", code: "AMOUNT_MISMATCH" };
  }

  try {
    const booking = await addon.confirmPaid({
      paymentReference: payment.reference,
      // The addon compares this against what it recorded when the customer
      // was sent to the gateway, and refuses a mismatch of its own accord.
      paidHalalas: payment.amountHalalas ?? 0,
      paymentMethod: payment.method ?? "card",
      gatewayPaymentId: payment.checkoutId,
    });

    return { kind: "confirmed", reference: booking.reference };
  } catch (error) {
    const appError: AppError = toAppError(error);

    // The customer has been charged. Whatever went wrong downstream, this
    // cannot end as a plain error page — it has to become a task for staff.
    console.error("[payment] settled but booking not confirmed", {
      code: appError.code,
      reference: payment.reference,
    });

    return { kind: "needs_attention", code: appError.code };
  }
}
