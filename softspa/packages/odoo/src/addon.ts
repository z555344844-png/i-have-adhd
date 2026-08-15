import { AppError, type Slot, odooDatetimeToIso } from "@softspa/core";
import { z } from "zod";
import { faultToAppError } from "./faults";
import { toSlot } from "./mappers";
import { rawSlotSchema } from "./schema";
import { FetchTransport, type JsonRpcResponse, type Transport } from "./transport";

/**
 * Client for the `softspa_api` Odoo addon.
 *
 * Everything that must be atomic goes through here rather than through
 * `execute_kw`. Checking availability and creating an appointment as two
 * separate RPCs leaves a window in which another customer takes the slot; the
 * addon does both inside one Odoo transaction with a row lock, so the window
 * does not exist.
 *
 * The addon is also where the price is recomputed at the moment of booking,
 * so a stale page cannot lock in yesterday's price.
 */

export interface AddonClientOptions {
  url: string;
  /** Shared secret. Sent as a header, never in a query string. */
  addonKey: string;
  timeoutMs?: number;
  transport?: Transport;
}

const ADDON_BASE = "/softspa/api/v1";

export const holdResultSchema = z.object({
  hold_token: z.string().min(1),
  expires_at: z.string(),
  price: z.number(),
  currency: z.string(),
  duration_minutes: z.number().int().positive(),
});

export const attachPaymentResultSchema = z.object({
  payment_reference: z.string().min(1),
  expected_halalas: z.number().int().nonnegative(),
  expires_at: z.string(),
});

export const bookingResultSchema = z.object({
  event_id: z.number().int().positive(),
  reference: z.string().min(1),
  start: z.string(),
  stop: z.string(),
  status: z.string(),
  price: z.number(),
  currency: z.string(),
  partner_id: z.number().int().positive(),
  /** Present once module 4 posts the invoice. */
  invoice_id: z.number().int().positive().nullable().default(null),
});

export interface HoldSlotRequest {
  branchId: number;
  serviceId: number;
  /** UTC ISO. The addon re-derives the end from the appointment duration. */
  startsAt: string;
  /** Ties the hold, the payment and the booking together across retries. */
  idempotencyKey: string;
  resourceIds?: number[];
}

export interface ConfirmBookingRequest {
  holdToken: string;
  idempotencyKey: string;
  customer: {
    name: string;
    /** E.164 without `+`, already normalised. */
    phone: string;
    email?: string | undefined;
    locale: "ar" | "en";
    marketingConsent: boolean;
  };
  /** What the customer was shown, in halalas. The addon rejects a mismatch. */
  quotedPriceHalalas: number;
  paymentMethod: "on_arrival" | "prepaid";
  /** Set once the gateway has confirmed, in module 3. */
  paymentReference?: string | undefined;
  notes?: string | undefined;
  attribution?:
    | {
        source: string | null;
        campaign: string | null;
      }
    | undefined;
}

export class SoftSpaAddonClient {
  private readonly transport: Transport;
  private requestId = 0;

  constructor(private readonly options: AddonClientOptions) {
    this.transport =
      options.transport ??
      new FetchTransport(options.url, {
        // The addon authenticates on this header. Odoo logs full URLs, so a
        // secret in a query string would end up in the server log.
        "X-SoftSpa-Key": options.addonKey,
      });
  }

  /**
   * Live availability for a service at a branch.
   *
   * Odoo's own slot generator returns a nested month/week/day structure built
   * for its website widget. The addon flattens it, so a change to an Odoo
   * QWeb template cannot break our booking page.
   */
  async slots(params: {
    branchId: number;
    serviceId: number;
    /** Inclusive, `YYYY-MM-DD` in Riyadh terms. */
    fromDate: string;
    toDate: string;
  }): Promise<Slot[]> {
    const result = await this.call<{ slots: unknown[] }>("slots", {
      branch_id: params.branchId,
      service_id: params.serviceId,
      from_date: params.fromDate,
      to_date: params.toDate,
    });

    return z
      .array(rawSlotSchema)
      .parse(result.slots)
      .map(toSlot)
      .filter((slot) => slot.capacityRemaining > 0);
  }

  /**
   * Reserve a slot for a short window.
   *
   * The hold is a real `calendar.event` in a `held` state, so Odoo's own
   * availability calculation excludes it and a walk-in at the branch cannot
   * be double-booked into the same chair. It lapses on its own — a customer
   * who abandons checkout must not block a therapist for the afternoon.
   */
  async holdSlot(request: HoldSlotRequest) {
    const result = await this.call<unknown>("hold_slot", {
      branch_id: request.branchId,
      service_id: request.serviceId,
      start: request.startsAt,
      idempotency_key: request.idempotencyKey,
      resource_ids: request.resourceIds ?? [],
    });

    const parsed = holdResultSchema.parse(result);
    return {
      holdToken: parsed.hold_token,
      expiresAt: odooDatetimeToIso(parsed.expires_at),
      priceHalalas: Math.round(parsed.price * 100),
      currency: parsed.currency,
      durationMinutes: parsed.duration_minutes,
    };
  }

  /**
   * Turn a hold into a confirmed appointment.
   *
   * One transaction: upsert the customer, re-read the price, verify it still
   * matches what was quoted, promote the held event to confirmed, and record
   * the idempotency key. Calling it twice with the same key returns the same
   * booking rather than creating a second one — which matters, because a
   * customer on hotel wifi will double-submit.
   */
  async confirmBooking(request: ConfirmBookingRequest) {
    const result = await this.call<unknown>("confirm_booking", {
      hold_token: request.holdToken,
      idempotency_key: request.idempotencyKey,
      customer: {
        name: request.customer.name,
        phone: request.customer.phone,
        email: request.customer.email ?? null,
        lang: request.customer.locale,
        marketing_consent: request.customer.marketingConsent,
      },
      // Sent in halalas and compared as integers on the Odoo side. Comparing
      // floats across a JSON boundary is how a booking gets rejected for a
      // one-halala difference that does not exist.
      quoted_price_halalas: request.quotedPriceHalalas,
      payment_method: request.paymentMethod,
      payment_reference: request.paymentReference ?? null,
      notes: request.notes ?? null,
      source: request.attribution?.source ?? null,
      campaign: request.attribution?.campaign ?? null,
    });

    const parsed = bookingResultSchema.parse(result);
    return {
      odooEventId: parsed.event_id,
      reference: parsed.reference,
      startsAt: odooDatetimeToIso(parsed.start),
      endsAt: odooDatetimeToIso(parsed.stop),
      status: parsed.status,
      priceHalalas: Math.round(parsed.price * 100),
      currency: parsed.currency,
      odooPartnerId: parsed.partner_id,
      invoiceId: parsed.invoice_id,
    };
  }

  /**
   * Bind a payment attempt to a held slot, before the customer pays.
   *
   * Everything needed to complete the booking is written now, while the
   * customer's details are in hand. The gateway's webhook carries only a
   * payment reference and an amount — if the details were not already
   * stored, a successful payment would have nowhere to go.
   */
  async attachPayment(request: {
    holdToken: string;
    paymentReference: string;
    gateway: string;
    customer: ConfirmBookingRequest["customer"];
    quotedPriceHalalas: number;
    notes?: string | undefined;
    attribution?: { source: string | null; campaign: string | null } | undefined;
  }) {
    const result = await this.call<unknown>("attach_payment", {
      hold_token: request.holdToken,
      payment_reference: request.paymentReference,
      gateway: request.gateway,
      customer: {
        name: request.customer.name,
        phone: request.customer.phone,
        email: request.customer.email ?? null,
        lang: request.customer.locale,
        marketing_consent: request.customer.marketingConsent,
      },
      quoted_price_halalas: request.quotedPriceHalalas,
      notes: request.notes ?? null,
      source: request.attribution?.source ?? null,
      campaign: request.attribution?.campaign ?? null,
    });

    const parsed = attachPaymentResultSchema.parse(result);
    return {
      paymentReference: parsed.payment_reference,
      expectedHalalas: parsed.expected_halalas,
      expiresAt: odooDatetimeToIso(parsed.expires_at),
    };
  }

  /**
   * Complete a booking that has been paid for.
   *
   * Called from the gateway webhook and from the customer's return trip,
   * whichever arrives first — neither is reliable on its own. Replaying it
   * is safe; an already-confirmed booking comes back unchanged.
   */
  async confirmPaid(request: {
    paymentReference: string;
    paidHalalas: number;
    paymentMethod: string;
    gatewayPaymentId?: string | undefined;
  }) {
    const result = await this.call<unknown>("confirm_paid", {
      payment_reference: request.paymentReference,
      paid_halalas: request.paidHalalas,
      payment_method: request.paymentMethod,
      gateway_payment_id: request.gatewayPaymentId ?? null,
    });

    const parsed = bookingResultSchema.parse(result);
    return {
      odooEventId: parsed.event_id,
      reference: parsed.reference,
      startsAt: odooDatetimeToIso(parsed.start),
      endsAt: odooDatetimeToIso(parsed.stop),
      status: parsed.status,
      priceHalalas: Math.round(parsed.price * 100),
      currency: parsed.currency,
      odooPartnerId: parsed.partner_id,
      invoiceId: parsed.invoice_id,
    };
  }

  async releaseHold(holdToken: string): Promise<void> {
    await this.call("release_hold", { hold_token: holdToken });
  }

  async cancelBooking(params: { reference: string; reason?: string }): Promise<void> {
    await this.call("cancel_booking", {
      reference: params.reference,
      reason: params.reason ?? null,
    });
  }

  private async call<T>(endpoint: string, params: Record<string, unknown>): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.options.timeoutMs ?? 15_000);

    try {
      const raw = await this.transport.post(
        `${ADDON_BASE}/${endpoint}`,
        {
          jsonrpc: "2.0",
          method: "call",
          params,
          id: (this.requestId += 1),
        },
        controller.signal,
      );

      const response = raw as JsonRpcResponse<T>;
      if (response.error) {
        throw faultToAppError(response.error, { endpoint });
      }
      if (!("result" in response)) {
        throw new AppError("ODOO_REJECTED", {
          detail: `Addon endpoint ${endpoint} returned no result`,
          context: { endpoint },
        });
      }
      return response.result as T;
    } catch (error) {
      if (error instanceof AppError) throw error;
      const isAbort = error instanceof Error && error.name === "AbortError";
      throw new AppError("ODOO_UNAVAILABLE", {
        detail: isAbort
          ? `Addon endpoint ${endpoint} timed out`
          : `Addon endpoint ${endpoint} failed: ${
              error instanceof Error ? error.message : String(error)
            }`,
        cause: error,
        retryable: isAbort,
        context: { endpoint },
      });
    } finally {
      clearTimeout(timer);
    }
  }
}
