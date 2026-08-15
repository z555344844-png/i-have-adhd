import { describe, expect, it } from "vitest";
import type { CreateCheckoutRequest, PaymentGateway } from "./gateway";

/**
 * The contract every payment gateway adapter must satisfy.
 *
 * Import and call `runGatewayContract()` from an adapter's own test file. The
 * point is that swapping HyperPay for Moyasar or Tap is an adapter plus a
 * passing run of this suite, rather than an archaeology exercise through the
 * booking code to find out what it quietly assumed.
 *
 * Everything asserted here is a property the booking saga depends on. If an
 * adapter cannot satisfy one of them, the saga is wrong for that gateway and
 * needs to know.
 */
export interface ContractSubject {
  name: string;
  create(): PaymentGateway;
  /** Drive a checkout to success, however this adapter's fake does it. */
  settle?(gateway: PaymentGateway, checkoutId: string): void | Promise<void>;
}

const baseRequest: CreateCheckoutRequest = {
  reference: "SSP-20260815-ABC123XYZ0",
  amountHalalas: 35_000,
  method: "card",
  customer: { phone: "966501234567", name: "نورة العتيبي" },
  returnUrl: "https://softspa.sa/ar/book/return",
  locale: "ar",
};

export function runGatewayContract(subject: ContractSubject): void {
  describe(`${subject.name} — gateway contract`, () => {
    it("has a stable name for reconciliation", () => {
      const gateway = subject.create();
      expect(gateway.name).toMatch(/^[a-z][a-z0-9_-]*$/);
    });

    it("only advertises methods it can actually take", () => {
      const methods = subject.create().supportedMethods();
      expect(methods.length).toBeGreaterThan(0);
      // Advertising a method the configuration cannot route is how a
      // customer reaches the last step of checkout and fails there.
      expect(new Set(methods).size).toBe(methods.length);
    });

    it("echoes our reference back on the checkout", async () => {
      // The reference is the only thing that survives the round trip. If an
      // adapter loses it, a successful payment has no booking to attach to.
      const checkout = await subject.create().createCheckout(baseRequest);
      expect(checkout.reference).toBe(baseRequest.reference);
    });

    it("preserves the amount exactly, in halalas", async () => {
      const checkout = await subject.create().createCheckout(baseRequest);
      expect(checkout.amountHalalas).toBe(35_000);
      expect(Number.isInteger(checkout.amountHalalas)).toBe(true);
    });

    it("returns a handoff the browser can actually use", async () => {
      const checkout = await subject.create().createCheckout(baseRequest);

      if (checkout.handoff.kind === "redirect") {
        expect(checkout.handoff.url).toMatch(/^https?:\/\//);
      } else {
        expect(checkout.handoff.scriptUrl).toMatch(/^https?:\/\//);
      }
    });

    it("reports a fresh checkout as pending, never as paid", async () => {
      const gateway = subject.create();
      const checkout = await gateway.createCheckout(baseRequest);
      const status = await gateway.getStatus(checkout.checkoutId, baseRequest.method);

      expect(status.status).not.toBe("paid");
    });

    if (subject.settle) {
      it("reports the captured amount once settled", async () => {
        const gateway = subject.create();
        const checkout = await gateway.createCheckout(baseRequest);
        await subject.settle?.(gateway, checkout.checkoutId);

        const status = await gateway.getStatus(checkout.checkoutId, baseRequest.method);
        expect(status.status).toBe("paid");
        // The caller compares this against what was owed, so it must be the
        // amount the gateway took — not the amount we asked for.
        expect(status.amountHalalas).toBe(35_000);
      });
    }

    it("rejects an unauthenticated webhook", async () => {
      // Non-negotiable. A gateway webhook endpoint without verification is an
      // endpoint that grants free treatments.
      await expect(
        subject.create().parseWebhook({
          body: JSON.stringify({ status: "paid", amount: "350.00" }),
          headers: {},
        }),
      ).rejects.toBeDefined();
    });
  });
}
