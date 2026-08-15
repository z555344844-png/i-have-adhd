import type { Halalas, PaymentMethod } from "@softspa/core";

/**
 * The payment gateway interface.
 *
 * HyperPay is the chosen provider, but every concept here is deliberately
 * generic — Moyasar, Tap and PayTabs all fit behind it. Nothing outside
 * `src/hyperpay/` may import a HyperPay type, and the contract suite in
 * `gateway.contract.ts` runs against any implementation, so a second adapter
 * is a day's work rather than a refactor.
 *
 * Two rules the interface enforces by shape:
 *
 *   1. **Amounts are integer halalas everywhere.** Converting to the
 *      gateway's decimal string happens inside the adapter and nowhere else.
 *   2. **The gateway is never trusted about what was owed.** Every result
 *      reports the amount actually captured, so the caller can compare it
 *      against the booking price rather than assuming they agree.
 */

export type PaymentStatus =
  | "pending" // created, customer has not finished
  | "authorized" // funds held, not captured
  | "paid" // captured
  | "failed" // declined or errored, no money moved
  | "cancelled" // customer abandoned
  | "refunded"
  | "partially_refunded"
  /** The gateway said something we do not recognise. Never treat as paid. */
  | "unknown";

/** Statuses that mean money has actually moved. */
export const SETTLED_STATUSES: readonly PaymentStatus[] = [
  "paid",
  "refunded",
  "partially_refunded",
];

export interface CreateCheckoutRequest {
  /** Our reference. Must survive to the webhook — it is how we find the booking. */
  reference: string;
  amountHalalas: Halalas;
  /** Which brand group to route to. Mada and cards are separate rails. */
  method: PaymentMethod;
  customer: {
    /** E.164 without `+`. */
    phone: string;
    name: string;
    email?: string | undefined;
  };
  /** Where the gateway sends the customer back to. Must be absolute https. */
  returnUrl: string;
  locale: "ar" | "en";
  /** Free-form, echoed back on the webhook. Keep it small and non-personal. */
  metadata?: Record<string, string> | undefined;
}

export interface Checkout {
  /** The gateway's id for this attempt. */
  checkoutId: string;
  /** Our reference, echoed for correlation. */
  reference: string;
  amountHalalas: Halalas;
  method: PaymentMethod;
  /**
   * How the customer completes payment. `redirect` sends them to the
   * gateway; `widget` embeds a script on our own page. HyperPay's
   * COPYandPAY is a widget, Moyasar is a redirect.
   */
  handoff:
    { kind: "redirect"; url: string } | { kind: "widget"; scriptUrl: string; brands: string[] };
  expiresAt: string | null;
}

export interface PaymentResult {
  checkoutId: string;
  /** Our reference, as the gateway recorded it. */
  reference: string | null;
  status: PaymentStatus;
  /** What was actually captured. Compare against what was owed. */
  amountHalalas: Halalas | null;
  currency: string;
  method: PaymentMethod | null;
  /** The gateway's own code, kept verbatim for support and reconciliation. */
  gatewayCode: string;
  gatewayMessage: string;
  /** Last four digits, for the receipt. Never the full number. */
  cardLast4?: string | undefined;
  cardBrand?: string | undefined;
  /** Whether re-presenting the same payment could succeed. */
  retryable: boolean;
  processedAt: string | null;
}

export interface WebhookRequest {
  /** Raw body. Must be the unparsed bytes — signatures cover the exact bytes. */
  body: Uint8Array | string;
  headers: Record<string, string | undefined>;
}

export interface WebhookEvent {
  /** Ignore anything that isn't a payment outcome. */
  kind: "payment" | "refund" | "unknown";
  payment: PaymentResult;
  /** The gateway's event id, for de-duplication. */
  eventId: string | null;
}

export interface RefundRequest {
  /** The original payment, not the checkout. */
  paymentId: string;
  amountHalalas: Halalas;
  reason?: string | undefined;
}

export interface RefundResult {
  refundId: string;
  status: PaymentStatus;
  amountHalalas: Halalas;
  gatewayCode: string;
}

export interface PaymentGateway {
  /** Stable identifier, recorded on the Odoo invoice for reconciliation. */
  readonly name: string;

  /** Methods this configuration can actually take, today. */
  supportedMethods(): PaymentMethod[];

  createCheckout(request: CreateCheckoutRequest): Promise<Checkout>;

  /**
   * Ask the gateway what happened.
   *
   * Always available as a fallback for a webhook that never arrived — a
   * customer staring at a spinner because a webhook was dropped is the worst
   * outcome in this whole flow.
   */
  getStatus(checkoutId: string, method: PaymentMethod): Promise<PaymentResult>;

  /**
   * Verify and decode a webhook.
   *
   * MUST reject anything whose signature or encryption does not verify.
   * A gateway webhook endpoint is a public URL that says "this person paid";
   * without verification it is an endpoint that grants free treatments.
   */
  parseWebhook(request: WebhookRequest): Promise<WebhookEvent>;

  refund(request: RefundRequest): Promise<RefundResult>;
}

export class PaymentGatewayError extends Error {
  constructor(
    message: string,
    readonly options: {
      code: string;
      retryable: boolean;
      /** True when the customer's money may have moved despite the error. */
      ambiguous?: boolean;
      cause?: unknown;
    },
  ) {
    super(message, { cause: options.cause });
    this.name = "PaymentGatewayError";
  }

  get retryable(): boolean {
    return this.options.retryable;
  }

  /**
   * An ambiguous failure must never be retried blindly and must never be
   * reported to the customer as "not charged" — a timeout after the gateway
   * accepted the card is exactly this case.
   */
  get ambiguous(): boolean {
    return this.options.ambiguous ?? false;
  }
}
