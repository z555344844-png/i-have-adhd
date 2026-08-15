import type { Halalas, PaymentMethod } from "@softspa/core";
import { z } from "zod";
import { gatewayAmountToHalalas, halalasToGatewayAmount } from "../amounts";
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
import { classifyResultCode } from "./result-codes";
import { decryptWebhook } from "./webhook";

/**
 * HyperPay (OPPWA) COPYandPAY.
 *
 * Flow: create a checkout server-side, hand the returned id to the browser,
 * which loads HyperPay's widget script and collects the card. HyperPay then
 * redirects the customer back to us and — separately — posts an encrypted
 * webhook. Both paths converge on `getStatus`, because neither alone is
 * reliable: the redirect is lost if the customer closes the tab, and the
 * webhook is lost if our endpoint is briefly down.
 */

export interface HyperPayOptions {
  /** `https://eu-test.oppwa.com` or `https://oppwa.com`. */
  baseUrl: string;
  accessToken: string;
  /**
   * One entity per brand group.
   *
   * Mada is a separate entity, not a brand within the card entity. Routing a
   * Mada card through the card entity is declined at the acquirer, and the
   * decline message does not say why — this is the single most common
   * HyperPay integration mistake in Saudi Arabia.
   */
  entityIds: {
    card: string;
    mada: string;
    applePay?: string | undefined;
    stcPay?: string | undefined;
  };
  /** Notification key from the portal, hex. Decrypts webhooks. */
  webhookSecretHex: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

const resultSchema = z.object({
  code: z.string(),
  description: z.string().optional().default(""),
});

const checkoutResponseSchema = z.object({
  id: z.string().min(1),
  result: resultSchema,
  ndc: z.string().optional(),
});

const paymentResponseSchema = z.object({
  id: z.string().optional(),
  result: resultSchema,
  merchantTransactionId: z.string().optional(),
  amount: z.union([z.string(), z.number()]).optional(),
  currency: z.string().optional().default("SAR"),
  paymentBrand: z.string().optional(),
  paymentType: z.string().optional(),
  timestamp: z.string().optional(),
  card: z
    .object({
      last4Digits: z.string().optional(),
      bin: z.string().optional(),
    })
    .optional(),
});

/** Which HyperPay brands each of our methods maps to, for the widget. */
const BRANDS: Record<string, string[]> = {
  mada: ["MADA"],
  card: ["VISA", "MASTER", "AMEX"],
  apple_pay: ["APPLEPAY"],
  stc_pay: ["STC_PAY"],
};

export class HyperPayGateway implements PaymentGateway {
  readonly name = "hyperpay";
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly options: HyperPayOptions) {
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  supportedMethods(): PaymentMethod[] {
    const methods: PaymentMethod[] = ["mada", "card"];
    if (this.options.entityIds.applePay) methods.push("apple_pay");
    if (this.options.entityIds.stcPay) methods.push("stc_pay");
    return methods;
  }

  private entityFor(method: PaymentMethod): string {
    switch (method) {
      case "mada":
        return this.options.entityIds.mada;
      case "card":
        return this.options.entityIds.card;
      case "apple_pay":
        if (!this.options.entityIds.applePay) {
          throw new PaymentGatewayError("Apple Pay is not configured", {
            code: "METHOD_UNAVAILABLE",
            retryable: false,
          });
        }
        return this.options.entityIds.applePay;
      case "stc_pay":
        if (!this.options.entityIds.stcPay) {
          throw new PaymentGatewayError("STC Pay is not configured", {
            code: "METHOD_UNAVAILABLE",
            retryable: false,
          });
        }
        return this.options.entityIds.stcPay;
      default:
        throw new PaymentGatewayError(`HyperPay cannot take ${method}`, {
          code: "METHOD_UNAVAILABLE",
          retryable: false,
        });
    }
  }

  async createCheckout(request: CreateCheckoutRequest): Promise<Checkout> {
    const entityId = this.entityFor(request.method);

    const form = new URLSearchParams({
      entityId,
      amount: halalasToGatewayAmount(request.amountHalalas),
      currency: "SAR",
      // DB = debit, i.e. authorise and capture in one step. The treatment is
      // delivered on the day, so there is nothing to gain from a separate
      // capture and a lot of reconciliation work to lose.
      paymentType: "DB",
      merchantTransactionId: request.reference,
      "customer.givenName": request.customer.name.slice(0, 48),
      "customer.mobile": `+${request.customer.phone}`,
      "billing.country": "SA",
      shopperResultUrl: request.returnUrl,
    });

    if (request.customer.email) {
      form.set("customer.email", request.customer.email);
    }

    // HyperPay echoes these back on the webhook. Nothing personal goes here:
    // custom parameters appear in gateway-side logs and reports.
    for (const [key, value] of Object.entries(request.metadata ?? {})) {
      form.set(`customParameters[${key}]`, value.slice(0, 255));
    }

    const raw = await this.post("/v1/checkouts", form);
    const parsed = checkoutResponseSchema.safeParse(raw);

    if (!parsed.success) {
      throw new PaymentGatewayError("HyperPay returned an unrecognised checkout response", {
        code: "GATEWAY_CONTRACT",
        retryable: false,
      });
    }

    const classified = classifyResultCode(parsed.data.result.code);
    // Creating a checkout should return a success family code. Anything else
    // means the request was rejected before the customer ever saw a form.
    if (classified.status !== "paid" && classified.status !== "pending") {
      throw new PaymentGatewayError(
        `HyperPay refused the checkout: ${parsed.data.result.code} ${parsed.data.result.description}`,
        { code: parsed.data.result.code, retryable: classified.retryable },
      );
    }

    return {
      checkoutId: parsed.data.id,
      reference: request.reference,
      amountHalalas: request.amountHalalas,
      method: request.method,
      handoff: {
        kind: "widget",
        scriptUrl: `${this.options.baseUrl}/v1/paymentWidgets.js?checkoutId=${encodeURIComponent(
          parsed.data.id,
        )}`,
        brands: BRANDS[request.method] ?? BRANDS.card ?? [],
      },
      // HyperPay checkouts expire after 30 minutes. Stated explicitly so the
      // slot hold can be sized to match rather than guessed at.
      expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
    };
  }

  async getStatus(checkoutId: string, method: PaymentMethod): Promise<PaymentResult> {
    const entityId = this.entityFor(method);
    const raw = await this.get(
      `/v1/checkouts/${encodeURIComponent(checkoutId)}/payment?entityId=${encodeURIComponent(entityId)}`,
    );
    return this.toPaymentResult(checkoutId, raw);
  }

  async parseWebhook(request: WebhookRequest): Promise<WebhookEvent> {
    const payload = decryptWebhook({
      secretHex: this.options.webhookSecretHex,
      headers: request.headers,
      body: request.body,
    });

    const envelope = z
      .object({
        type: z.string().optional(),
        payload: z.record(z.unknown()).optional(),
      })
      .safeParse(payload);

    // HyperPay wraps the transaction in `{ type, payload }`, but older
    // configurations post the transaction directly. Accept both rather than
    // dropping a real payment over an envelope difference.
    const body = envelope.success && envelope.data.payload ? envelope.data.payload : payload;
    const type = envelope.success ? (envelope.data.type ?? "") : "";

    const result = this.toPaymentResult((body as { id?: string }).id ?? "", body);

    return {
      kind: type.toUpperCase().includes("REFUND")
        ? "refund"
        : result.gatewayCode
          ? "payment"
          : "unknown",
      payment: result,
      eventId: (body as { id?: string }).id ?? null,
    };
  }

  async refund(request: RefundRequest): Promise<RefundResult> {
    const form = new URLSearchParams({
      // A refund is issued against the card entity regardless of how the
      // original was routed; HyperPay resolves the rail from the payment id.
      entityId: this.options.entityIds.card,
      amount: halalasToGatewayAmount(request.amountHalalas),
      currency: "SAR",
      paymentType: "RF",
    });

    const raw = await this.post(`/v1/payments/${encodeURIComponent(request.paymentId)}`, form);
    const parsed = paymentResponseSchema.parse(raw);
    const classified = classifyResultCode(parsed.result.code);

    if (classified.status !== "paid") {
      throw new PaymentGatewayError(
        `HyperPay refused the refund: ${parsed.result.code} ${parsed.result.description}`,
        { code: parsed.result.code, retryable: classified.retryable },
      );
    }

    return {
      refundId: parsed.id ?? request.paymentId,
      status: "refunded",
      amountHalalas: request.amountHalalas,
      gatewayCode: parsed.result.code,
    };
  }

  // ------------------------------------------------------------------

  private toPaymentResult(checkoutId: string, raw: unknown): PaymentResult {
    const parsed = paymentResponseSchema.safeParse(raw);

    if (!parsed.success) {
      // An unparseable response is emphatically not a payment.
      return {
        checkoutId,
        reference: null,
        status: "unknown",
        amountHalalas: null,
        currency: "SAR",
        method: null,
        gatewayCode: "",
        gatewayMessage: "unrecognised HyperPay response",
        retryable: true,
        processedAt: null,
      };
    }

    const data = parsed.data;
    const classified = classifyResultCode(data.result.code);

    let amountHalalas: Halalas | null = null;
    if (data.amount !== undefined) {
      try {
        amountHalalas = gatewayAmountToHalalas(data.amount);
      } catch {
        // A malformed amount must not become a silent zero. Leaving it null
        // makes the caller's amount check fail, which routes the booking to
        // the needs-attention queue — the correct outcome.
        amountHalalas = null;
      }
    }

    return {
      checkoutId: checkoutId || (data.id ?? ""),
      reference: data.merchantTransactionId ?? null,
      status: classified.status,
      amountHalalas,
      currency: data.currency ?? "SAR",
      method: brandToMethod(data.paymentBrand),
      gatewayCode: data.result.code,
      gatewayMessage: data.result.description || classified.label,
      cardLast4: data.card?.last4Digits,
      cardBrand: data.paymentBrand,
      retryable: classified.retryable,
      processedAt: data.timestamp ?? null,
    };
  }

  private async post(path: string, form: URLSearchParams): Promise<unknown> {
    return this.request(path, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.options.accessToken}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: form.toString(),
    });
  }

  private async get(path: string): Promise<unknown> {
    return this.request(path, {
      method: "GET",
      headers: { Authorization: `Bearer ${this.options.accessToken}` },
    });
  }

  private async request(path: string, init: RequestInit): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.options.timeoutMs ?? 20_000);

    try {
      const response = await this.fetchImpl(`${this.options.baseUrl}${path}`, {
        ...init,
        signal: controller.signal,
      });

      const text = await response.text();
      let body: unknown;
      try {
        body = JSON.parse(text);
      } catch {
        throw new PaymentGatewayError(
          `HyperPay returned a non-JSON body (HTTP ${response.status})`,
          { code: "GATEWAY_CONTRACT", retryable: response.status >= 500 },
        );
      }

      // HyperPay uses HTTP status meaningfully, but a 400 still carries a
      // result code worth surfacing — it is usually a configuration error
      // that says exactly what is wrong.
      if (!response.ok && response.status >= 500) {
        throw new PaymentGatewayError(`HyperPay returned HTTP ${response.status}`, {
          code: "GATEWAY_UNAVAILABLE",
          retryable: true,
          // A 5xx on a POST that may already have taken the card.
          ambiguous: init.method === "POST",
        });
      }

      return body;
    } catch (error) {
      if (error instanceof PaymentGatewayError) throw error;

      const isAbort = error instanceof Error && error.name === "AbortError";
      throw new PaymentGatewayError(
        isAbort ? "HyperPay request timed out" : `HyperPay request failed: ${String(error)}`,
        {
          code: isAbort ? "GATEWAY_TIMEOUT" : "GATEWAY_UNREACHABLE",
          retryable: true,
          // A timeout on a POST is the dangerous case: the card may have been
          // charged and we simply did not hear about it. Never report this to
          // a customer as "you have not been charged".
          ambiguous: init.method === "POST",
          cause: error,
        },
      );
    } finally {
      clearTimeout(timer);
    }
  }
}

function brandToMethod(brand: string | undefined): PaymentMethod | null {
  if (!brand) return null;
  const upper = brand.toUpperCase();
  if (upper === "MADA") return "mada";
  if (upper === "APPLEPAY") return "apple_pay";
  if (upper === "STC_PAY") return "stc_pay";
  if (["VISA", "MASTER", "MASTERCARD", "AMEX"].includes(upper)) return "card";
  return null;
}
