import { describe, expect, it, vi } from "vitest";
import { PaymentGatewayError } from "../gateway";
import {
  WEBHOOK_SECRET_HEX,
  checkoutCreated,
  checkoutRejected,
  encryptWebhook,
  paymentDeclined,
  paymentPending,
  paymentShort,
  paymentSuccessful,
  webhookEnvelope,
} from "../testing/hyperpay-fixtures";
import { HyperPayGateway } from "./gateway";

interface Call {
  url: string;
  init: RequestInit;
}

function gateway(responses: unknown[], options: { status?: number } = {}) {
  const calls: Call[] = [];
  let index = 0;

  const fetchImpl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const body = responses[Math.min(index, responses.length - 1)];
    index += 1;
    return new Response(JSON.stringify(body), {
      status: options.status ?? 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as unknown as typeof fetch;

  const instance = new HyperPayGateway({
    baseUrl: "https://eu-test.oppwa.com",
    accessToken: "test-token",
    entityIds: {
      card: "8a8294174b7ecb28014b9699220015ca",
      mada: "8a8294174b7ecb28014b9699220015cb",
      applePay: "8a8294174b7ecb28014b9699220015cc",
    },
    webhookSecretHex: WEBHOOK_SECRET_HEX,
    fetchImpl,
  });

  return { instance, calls };
}

const baseRequest = {
  reference: "SS-2026-000123",
  amountHalalas: 35_000,
  method: "mada" as const,
  customer: { phone: "966501234567", name: "نورة العتيبي" },
  returnUrl: "https://softspa.sa/ar/book/return",
  locale: "ar" as const,
};

describe("supportedMethods", () => {
  it("only advertises methods that are actually configured", () => {
    const { instance } = gateway([checkoutCreated]);
    expect(instance.supportedMethods()).toEqual(["mada", "card", "apple_pay"]);
  });

  it("omits Apple Pay when no entity is configured", () => {
    const instance = new HyperPayGateway({
      baseUrl: "https://eu-test.oppwa.com",
      accessToken: "t",
      entityIds: { card: "c-00000000", mada: "m-00000000" },
      webhookSecretHex: WEBHOOK_SECRET_HEX,
    });
    expect(instance.supportedMethods()).not.toContain("apple_pay");
  });
});

describe("createCheckout", () => {
  it("routes Mada to the Mada entity, not the card entity", async () => {
    // The single most common HyperPay mistake in Saudi Arabia. A Mada card
    // sent to the card entity is declined at the acquirer, and the decline
    // message does not say why.
    const { instance, calls } = gateway([checkoutCreated]);
    await instance.createCheckout(baseRequest);

    const body = new URLSearchParams(calls[0]?.init.body as string);
    expect(body.get("entityId")).toBe("8a8294174b7ecb28014b9699220015cb");
  });

  it("routes cards to the card entity", async () => {
    const { instance, calls } = gateway([checkoutCreated]);
    await instance.createCheckout({ ...baseRequest, method: "card" });

    const body = new URLSearchParams(calls[0]?.init.body as string);
    expect(body.get("entityId")).toBe("8a8294174b7ecb28014b9699220015ca");
  });

  it("sends the amount with exactly two decimals", async () => {
    const { instance, calls } = gateway([checkoutCreated]);
    await instance.createCheckout({ ...baseRequest, amountHalalas: 34_999 });

    const body = new URLSearchParams(calls[0]?.init.body as string);
    expect(body.get("amount")).toBe("349.99");
    expect(body.get("currency")).toBe("SAR");
  });

  it("captures in one step rather than authorising separately", async () => {
    // The treatment is delivered on the day; a separate capture step buys
    // nothing and doubles the reconciliation work.
    const { instance, calls } = gateway([checkoutCreated]);
    await instance.createCheckout(baseRequest);

    expect(new URLSearchParams(calls[0]?.init.body as string).get("paymentType")).toBe("DB");
  });

  it("sends our reference so the webhook can be matched to a booking", async () => {
    const { instance, calls } = gateway([checkoutCreated]);
    await instance.createCheckout(baseRequest);

    expect(new URLSearchParams(calls[0]?.init.body as string).get("merchantTransactionId")).toBe(
      "SS-2026-000123",
    );
  });

  it("returns a widget handoff with the right brands", async () => {
    const { instance } = gateway([checkoutCreated]);
    const checkout = await instance.createCheckout(baseRequest);

    expect(checkout.handoff).toMatchObject({ kind: "widget", brands: ["MADA"] });
    expect(checkout.checkoutId).toBe(checkoutCreated.id);
  });

  it("authenticates with a bearer token, never a query parameter", async () => {
    const { instance, calls } = gateway([checkoutCreated]);
    await instance.createCheckout(baseRequest);

    expect((calls[0]?.init.headers as Record<string, string>).Authorization).toBe(
      "Bearer test-token",
    );
    expect(calls[0]?.url).not.toContain("test-token");
  });

  it("throws rather than returning a broken checkout when HyperPay refuses", async () => {
    const { instance } = gateway([checkoutRejected]);
    await expect(instance.createCheckout(baseRequest)).rejects.toBeInstanceOf(PaymentGatewayError);
  });

  it("refuses a method with no configured entity", async () => {
    const instance = new HyperPayGateway({
      baseUrl: "https://eu-test.oppwa.com",
      accessToken: "t",
      entityIds: { card: "c-00000000", mada: "m-00000000" },
      webhookSecretHex: WEBHOOK_SECRET_HEX,
    });

    await expect(
      instance.createCheckout({ ...baseRequest, method: "apple_pay" }),
    ).rejects.toMatchObject({ options: { code: "METHOD_UNAVAILABLE" } });
  });
});

describe("getStatus", () => {
  it("reports a successful payment with the captured amount", async () => {
    const { instance } = gateway([paymentSuccessful]);
    const result = await instance.getStatus("checkout-1", "mada");

    expect(result).toMatchObject({
      status: "paid",
      amountHalalas: 35_000,
      reference: "SS-2026-000123",
      method: "mada",
      cardLast4: "1234",
    });
  });

  it("reports a decline as failed, with the gateway's own code kept", async () => {
    const { instance } = gateway([paymentDeclined]);
    const result = await instance.getStatus("checkout-2", "card");

    expect(result.status).toBe("failed");
    // Kept verbatim: support and the acquirer both speak in these codes.
    expect(result.gatewayCode).toBe("800.100.151");
  });

  it("reports a pending payment as pending, never as paid", async () => {
    const { instance } = gateway([paymentPending]);
    expect((await instance.getStatus("checkout-3", "card")).status).toBe("pending");
  });

  it("reports a short capture with the amount actually taken", async () => {
    // The caller compares this against what was owed. Reporting the amount
    // we asked for instead would hide a partial capture completely.
    const { instance } = gateway([paymentShort]);
    const result = await instance.getStatus("checkout-4", "mada");

    expect(result.status).toBe("paid");
    expect(result.amountHalalas).toBe(30_000);
  });

  it("never reports paid for a response it cannot parse", async () => {
    const { instance } = gateway([{ unexpected: true }]);
    const result = await instance.getStatus("checkout-5", "card");

    expect(result.status).toBe("unknown");
    expect(result.amountHalalas).toBeNull();
  });

  it("leaves the amount null when the gateway sends a malformed one", async () => {
    // Null fails the caller's amount check, routing the booking to the
    // needs-attention queue. A silent zero would not.
    const { instance } = gateway([{ ...paymentSuccessful, amount: "3.5e2" }]);
    expect((await instance.getStatus("checkout-6", "mada")).amountHalalas).toBeNull();
  });
});

describe("network failures", () => {
  it("marks a timed-out POST ambiguous — the card may have been charged", async () => {
    const fetchImpl = vi.fn(async () => {
      const error = new Error("aborted");
      error.name = "AbortError";
      throw error;
    }) as unknown as typeof fetch;

    const instance = new HyperPayGateway({
      baseUrl: "https://eu-test.oppwa.com",
      accessToken: "t",
      entityIds: { card: "c-00000000", mada: "m-00000000" },
      webhookSecretHex: WEBHOOK_SECRET_HEX,
      fetchImpl,
    });

    try {
      await instance.createCheckout(baseRequest);
      expect.unreachable();
    } catch (error) {
      const gatewayError = error as PaymentGatewayError;
      // This must never be reported to a customer as "you have not been
      // charged" — we genuinely do not know.
      expect(gatewayError.ambiguous).toBe(true);
      expect(gatewayError.retryable).toBe(true);
    }
  });

  it("marks a read timeout retryable but not ambiguous", async () => {
    const fetchImpl = vi.fn(async () => {
      const error = new Error("aborted");
      error.name = "AbortError";
      throw error;
    }) as unknown as typeof fetch;

    const instance = new HyperPayGateway({
      baseUrl: "https://eu-test.oppwa.com",
      accessToken: "t",
      entityIds: { card: "c-00000000", mada: "m-00000000" },
      webhookSecretHex: WEBHOOK_SECRET_HEX,
      fetchImpl,
    });

    try {
      await instance.getStatus("checkout-1", "card");
      expect.unreachable();
    } catch (error) {
      // A GET moves no money.
      expect((error as PaymentGatewayError).ambiguous).toBe(false);
    }
  });

  it("rejects a non-JSON body rather than guessing at it", async () => {
    const fetchImpl = vi.fn(
      async () => new Response("<html>maintenance</html>", { status: 200 }),
    ) as unknown as typeof fetch;

    const instance = new HyperPayGateway({
      baseUrl: "https://eu-test.oppwa.com",
      accessToken: "t",
      entityIds: { card: "c-00000000", mada: "m-00000000" },
      webhookSecretHex: WEBHOOK_SECRET_HEX,
      fetchImpl,
    });

    await expect(instance.getStatus("checkout-1", "card")).rejects.toMatchObject({
      options: { code: "GATEWAY_CONTRACT" },
    });
  });
});

describe("parseWebhook", () => {
  it("decrypts and classifies a payment notification", async () => {
    const { instance } = gateway([]);
    const { body, headers } = encryptWebhook(webhookEnvelope(paymentSuccessful));

    const event = await instance.parseWebhook({ body, headers });

    expect(event.kind).toBe("payment");
    expect(event.payment).toMatchObject({
      status: "paid",
      amountHalalas: 35_000,
      reference: "SS-2026-000123",
    });
  });

  it("accepts a bare transaction without the envelope", async () => {
    // Older HyperPay configurations post the transaction directly. Dropping
    // a real payment over an envelope difference is not acceptable.
    const { instance } = gateway([]);
    const { body, headers } = encryptWebhook(paymentSuccessful);

    const event = await instance.parseWebhook({ body, headers });
    expect(event.payment.status).toBe("paid");
  });

  it("distinguishes a refund notification", async () => {
    const { instance } = gateway([]);
    const { body, headers } = encryptWebhook(webhookEnvelope(paymentSuccessful, "REFUND"));

    expect((await instance.parseWebhook({ body, headers })).kind).toBe("refund");
  });

  it("refuses a forged notification", async () => {
    const { instance } = gateway([]);
    const { body, headers } = encryptWebhook(paymentSuccessful, {
      secretHex: "ff".repeat(32),
    });

    await expect(instance.parseWebhook({ body, headers })).rejects.toThrow(/failed authentication/);
  });
});

describe("refund", () => {
  it("issues a refund for the exact amount", async () => {
    const { instance, calls } = gateway([
      { ...paymentSuccessful, result: { code: "000.000.000" } },
    ]);
    const result = await instance.refund({ paymentId: "pay-1", amountHalalas: 35_000 });

    expect(result).toMatchObject({ status: "refunded", amountHalalas: 35_000 });
    const body = new URLSearchParams(calls[0]?.init.body as string);
    expect(body.get("paymentType")).toBe("RF");
    expect(body.get("amount")).toBe("350.00");
  });

  it("throws when the gateway refuses the refund", async () => {
    const { instance } = gateway([paymentDeclined]);
    await expect(
      instance.refund({ paymentId: "pay-1", amountHalalas: 35_000 }),
    ).rejects.toBeInstanceOf(PaymentGatewayError);
  });
});
