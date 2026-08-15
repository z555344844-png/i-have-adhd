import "server-only";

import { HyperPayGateway, type PaymentGateway } from "@softspa/payments";
import { FakePaymentGateway } from "@softspa/payments/testing";

/**
 * Resolve the payment gateway for this environment.
 *
 * HyperPay whenever it is configured. Otherwise, outside production, the fake
 * gateway — merchant onboarding and Mada certification take longer than the
 * integration does, and the flow needs to be walkable before they finish.
 *
 * In production with no HyperPay configuration this returns undefined rather
 * than falling back. A fake gateway in production is a machine for giving
 * away treatments.
 */
let cached: PaymentGateway | undefined;

export function getPaymentGateway(): PaymentGateway | undefined {
  if (cached) return cached;

  const baseUrl = process.env.HYPERPAY_BASE_URL;
  const accessToken = process.env.HYPERPAY_ACCESS_TOKEN;
  const card = process.env.HYPERPAY_ENTITY_ID_CARD;
  const mada = process.env.HYPERPAY_ENTITY_ID_MADA;
  const webhookSecretHex = process.env.HYPERPAY_WEBHOOK_SECRET;

  if (baseUrl && accessToken && card && mada && webhookSecretHex) {
    cached = new HyperPayGateway({
      baseUrl,
      accessToken,
      entityIds: {
        card,
        mada,
        applePay: process.env.HYPERPAY_ENTITY_ID_APPLEPAY,
        stcPay: process.env.HYPERPAY_ENTITY_ID_STCPAY,
      },
      webhookSecretHex,
    });
    return cached;
  }

  if (process.env.NODE_ENV === "production") return undefined;

  cached = new FakePaymentGateway();
  return cached;
}

export function resetPaymentGateway(): void {
  cached = undefined;
}

/**
 * Whether online payment can be offered right now.
 *
 * Pay-on-arrival always works and does not depend on this — a gateway outage
 * must not stop a customer booking a treatment.
 */
export function isOnlinePaymentAvailable(): boolean {
  return getPaymentGateway() !== undefined;
}
