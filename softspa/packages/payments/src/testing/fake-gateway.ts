import type { Halalas, PaymentMethod } from "@softspa/core";
import {
  type Checkout,
  type CreateCheckoutRequest,
  type PaymentGateway,
  PaymentGatewayError,
  type PaymentResult,
  type RefundRequest,
  type RefundResult,
  type WebhookEvent,
  type WebhookRequest,
} from "../gateway";

/**
 * An in-memory gateway.
 *
 * Two uses. In tests it lets the booking saga be exercised across every
 * payment outcome without a network. In local development it lets the whole
 * flow be walked through before HyperPay merchant onboarding finishes, which
 * takes longer than the integration does.
 *
 * It refuses to construct in production. A fake gateway that reports
 * "paid" is a machine for giving away treatments.
 */
export class FakePaymentGateway implements PaymentGateway {
  readonly name = "fake";
  readonly checkouts = new Map<string, { request: CreateCheckoutRequest; status: PaymentResult }>();

  /** Set to force the next createCheckout to fail. */
  failNextCheckout: PaymentGatewayError | undefined;

  constructor(private readonly options: { allowInProduction?: boolean } = {}) {
    if (process.env.NODE_ENV === "production" && !options.allowInProduction) {
      throw new Error(
        "FakePaymentGateway must never run in production — it reports payments that never happened.",
      );
    }
  }

  supportedMethods(): PaymentMethod[] {
    return ["mada", "card", "apple_pay", "on_arrival"];
  }

  async createCheckout(request: CreateCheckoutRequest): Promise<Checkout> {
    if (this.failNextCheckout) {
      const error = this.failNextCheckout;
      this.failNextCheckout = undefined;
      throw error;
    }

    const checkoutId = `fake_${request.reference}`;
    this.checkouts.set(checkoutId, {
      request,
      status: {
        checkoutId,
        reference: request.reference,
        status: "pending",
        amountHalalas: request.amountHalalas,
        currency: "SAR",
        method: request.method,
        gatewayCode: "000.200.100",
        gatewayMessage: "checkout created",
        retryable: false,
        processedAt: null,
      },
    });

    return {
      checkoutId,
      reference: request.reference,
      amountHalalas: request.amountHalalas,
      method: request.method,
      handoff: { kind: "redirect", url: `${request.returnUrl}?id=${checkoutId}` },
      expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
    };
  }

  async getStatus(checkoutId: string): Promise<PaymentResult> {
    const entry = this.checkouts.get(checkoutId);
    if (!entry) {
      throw new PaymentGatewayError(`Unknown checkout ${checkoutId}`, {
        code: "NOT_FOUND",
        retryable: false,
      });
    }
    return entry.status;
  }

  async parseWebhook(request: WebhookRequest): Promise<WebhookEvent> {
    const body =
      typeof request.body === "string" ? request.body : Buffer.from(request.body).toString("utf8");
    const parsed = JSON.parse(body) as { checkoutId: string };
    const entry = this.checkouts.get(parsed.checkoutId);
    if (!entry) {
      throw new PaymentGatewayError("Unknown checkout in webhook", {
        code: "NOT_FOUND",
        retryable: false,
      });
    }
    return { kind: "payment", payment: entry.status, eventId: parsed.checkoutId };
  }

  async refund(request: RefundRequest): Promise<RefundResult> {
    return {
      refundId: `refund_${request.paymentId}`,
      status: "refunded",
      amountHalalas: request.amountHalalas,
      gatewayCode: "000.000.000",
    };
  }

  // ---- test controls -------------------------------------------------

  /** Drive the checkout to paid, optionally for a different amount. */
  settle(checkoutId: string, options: { amountHalalas?: Halalas } = {}): void {
    const entry = this.checkouts.get(checkoutId);
    if (!entry) throw new Error(`Unknown checkout ${checkoutId}`);
    entry.status = {
      ...entry.status,
      status: "paid",
      amountHalalas: options.amountHalalas ?? entry.request.amountHalalas,
      gatewayCode: "000.100.110",
      gatewayMessage: "approved",
      cardLast4: "1234",
      processedAt: new Date().toISOString(),
    };
  }

  decline(checkoutId: string): void {
    const entry = this.checkouts.get(checkoutId);
    if (!entry) throw new Error(`Unknown checkout ${checkoutId}`);
    entry.status = {
      ...entry.status,
      status: "failed",
      gatewayCode: "800.100.151",
      gatewayMessage: "declined",
      retryable: false,
    };
  }
}
