"use server";

import { type AppError, isLocale, toAppError } from "@softspa/core";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { getCatalogueSource } from "@/lib/catalogue";
import { getPaymentGateway } from "@/lib/payments/gateway";
import { newPaymentReference } from "@/lib/payments/reference";
import { getAddonClient } from "./client";
import { bookingFormSchema, firstErrorKey } from "./schema";

export interface BookingActionState {
  status: "idle" | "error";
  /** A key under `book.errors`, or an AppError code the UI can translate. */
  errorKey?: string;
  errorCode?: string;
  /** Echoed back so the form does not lose what the customer typed. */
  values?: Record<string, string>;
}

/**
 * Create a booking: hold the slot, then confirm it.
 *
 * Two calls rather than one because module 3 slots payment in between — the
 * hold is what keeps the chair reserved while the customer is on the
 * gateway's 3-D Secure page. For pay-on-arrival the two run back to back.
 *
 * Every failure mode ends with the customer being told something true and
 * specific: the slot went, the price moved, the hold lapsed, or we could not
 * reach our system. None of them lose the form contents.
 */
export async function createBooking(
  _previous: BookingActionState,
  formData: FormData,
): Promise<BookingActionState> {
  const locale = await getLocale();
  const safeLocale = isLocale(locale) ? locale : "ar";

  const raw = Object.fromEntries(formData.entries());
  const values = Object.fromEntries(
    Object.entries(raw)
      .filter(([key]) => key !== "quotedPriceHalalas")
      .map(([key, value]) => [key, String(value)]),
  );

  const parsed = bookingFormSchema.safeParse(raw);
  if (!parsed.success) {
    return { status: "error", errorKey: firstErrorKey(parsed.error), values };
  }

  const input = parsed.data;
  const addon = getAddonClient();

  if (!addon) {
    // Booking is not wired up. Say so rather than failing opaquely.
    return { status: "error", errorCode: "ODOO_UNAVAILABLE", values };
  }

  // One key for the whole attempt. It ties the hold, the confirmation and —
  // from module 3 — the payment together, so a retry of any step lands on
  // the same booking instead of creating another.
  const idempotencyKey = crypto.randomUUID();

  let holdToken: string | undefined;

  try {
    // Re-read the price server-side. The value in the form came from a page
    // the customer may have had open for an hour, and it is the number they
    // are about to be charged.
    const source = getCatalogueSource();
    const service = await source.getServiceById(input.serviceId);
    if (!service) {
      return { status: "error", errorCode: "NOT_FOUND", values };
    }

    const hold = await addon.holdSlot({
      branchId: input.branchId,
      serviceId: input.serviceId,
      startsAt: input.startsAt,
      idempotencyKey,
    });
    holdToken = hold.holdToken;

    // ---- Online payment -------------------------------------------------
    if (input.paymentMethod !== "on_arrival") {
      const gateway = getPaymentGateway();
      if (!gateway) {
        // Never strand the customer. Pay-on-arrival always works, and a
        // gateway outage must not stop someone booking a treatment.
        return { status: "error", errorCode: "PAYMENT_UNAVAILABLE", values };
      }

      const paymentReference = newPaymentReference();

      // Write everything needed to finish the booking BEFORE the customer
      // leaves for the gateway. The webhook comes back carrying only a
      // reference and an amount — if the details were not stored first, a
      // successful payment would have nowhere to go.
      await addon.attachPayment({
        holdToken: hold.holdToken,
        paymentReference,
        gateway: gateway.name,
        customer: {
          name: input.name,
          phone: input.phone,
          email: input.email,
          locale: safeLocale,
          marketingConsent: input.marketingConsent,
        },
        quotedPriceHalalas: hold.priceHalalas,
        notes: input.notes,
        attribution: {
          source: input.source ?? null,
          campaign: input.campaign ?? null,
        },
      });

      const checkout = await gateway.createCheckout({
        reference: paymentReference,
        // The addon's price, not the browser's.
        amountHalalas: hold.priceHalalas,
        method: input.paymentMethod,
        customer: { phone: input.phone, name: input.name, email: input.email },
        returnUrl: absoluteUrl(`/${safeLocale}/book/return`),
        locale: safeLocale,
      });

      // The hold is now owned by the payment flow; do not release it in the
      // catch below just because this request is ending.
      holdToken = undefined;

      if (checkout.handoff.kind === "redirect") {
        redirect({ href: checkout.handoff.url as "/", locale: safeLocale });
      }

      redirect({
        href: `/book/pay?checkout=${encodeURIComponent(checkout.checkoutId)}&method=${input.paymentMethod}&ref=${encodeURIComponent(paymentReference)}`,
        locale: safeLocale,
      });
    }

    // ---- Pay on arrival --------------------------------------------------
    const booking = await addon.confirmBooking({
      holdToken: hold.holdToken,
      idempotencyKey,
      customer: {
        name: input.name,
        phone: input.phone,
        email: input.email,
        locale: safeLocale,
        marketingConsent: input.marketingConsent,
      },
      // The addon's price, not the browser's. Sending back what the customer
      // was shown would let a tampered form set its own price.
      quotedPriceHalalas: hold.priceHalalas,
      paymentMethod: "on_arrival",
      notes: input.notes,
      attribution: {
        source: input.source ?? null,
        campaign: input.campaign ?? null,
      },
    });

    redirect({
      href: `/book/confirmed?reference=${encodeURIComponent(booking.reference)}`,
      locale: safeLocale,
    });
  } catch (error) {
    // `redirect()` throws by design; let it through.
    if (isRedirectError(error)) throw error;

    // Release the hold so the slot is not blocked for ten minutes by a
    // failure the customer will retry in ten seconds.
    if (holdToken) {
      await addon.releaseHold(holdToken).catch(() => {
        // Best effort. The cron reaps it either way.
      });
    }

    const appError: AppError = toAppError(error);
    console.error("[booking] failed", {
      code: appError.code,
      // Never log the phone number or the name.
      branchId: input.branchId,
      serviceId: input.serviceId,
    });

    return { status: "error", errorCode: appError.code, values };
  }

  // Unreachable: redirect() above always throws.
  return { status: "idle" };
}

/** Absolute URL for a gateway return trip. Must be https in production. */
function absoluteUrl(path: string): string {
  const base = (process.env.PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");
  return `${base}${path}`;
}

function isRedirectError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    typeof (error as { digest: unknown }).digest === "string" &&
    (error as { digest: string }).digest.startsWith("NEXT_REDIRECT")
  );
}
