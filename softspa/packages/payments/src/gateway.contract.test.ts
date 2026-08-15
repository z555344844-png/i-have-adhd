import { vi } from "vitest";
import { runGatewayContract } from "./gateway.contract";
import { HyperPayGateway } from "./hyperpay/gateway";
import { FakePaymentGateway } from "./testing/fake-gateway";
import { WEBHOOK_SECRET_HEX, checkoutCreated, paymentPending } from "./testing/hyperpay-fixtures";

/**
 * Both adapters run the same contract.
 *
 * The fake is the one the booking saga's tests use, so if the two ever
 * diverge on a property the saga depends on, the saga is being tested against
 * behaviour production does not have.
 */

runGatewayContract({
  name: "FakePaymentGateway",
  create: () => new FakePaymentGateway(),
  settle: (gateway, checkoutId) => {
    (gateway as FakePaymentGateway).settle(checkoutId);
  },
});

runGatewayContract({
  name: "HyperPayGateway",
  create: () => {
    // `createCheckout` then `getStatus` — the order the contract calls them.
    let call = 0;
    const fetchImpl = vi.fn(async () => {
      const body = call++ === 0 ? checkoutCreated : paymentPending;
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as unknown as typeof fetch;

    return new HyperPayGateway({
      baseUrl: "https://eu-test.oppwa.com",
      accessToken: "contract-token",
      entityIds: { card: "card-entity-0000", mada: "mada-entity-0000" },
      webhookSecretHex: WEBHOOK_SECRET_HEX,
      fetchImpl,
    });
  },
});
