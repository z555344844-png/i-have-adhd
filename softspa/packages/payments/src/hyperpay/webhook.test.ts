import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { PaymentGatewayError } from "../gateway";
import {
  WEBHOOK_SECRET_HEX,
  encryptWebhook,
  paymentSuccessful,
} from "../testing/hyperpay-fixtures";
import { decryptWebhook, signaturesMatch } from "./webhook";

/**
 * This endpoint's entire job is to say "this person paid". Every test here
 * is about the same question: can anyone who does not hold the key make it
 * say that?
 */
describe("decryptWebhook", () => {
  it("decrypts a genuine notification", () => {
    const { body, headers } = encryptWebhook(paymentSuccessful);
    const decrypted = decryptWebhook({ secretHex: WEBHOOK_SECRET_HEX, headers, body });

    expect(decrypted).toMatchObject({
      merchantTransactionId: "SS-2026-000123",
      result: { code: "000.100.110" },
    });
  });

  it("finds the headers whatever case a proxy used", () => {
    // Every load balancer normalises header case differently. Looking up the
    // exact case is a bug that only appears behind a different proxy.
    const { body, headers } = encryptWebhook(paymentSuccessful);
    const lowered = Object.fromEntries(
      Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]),
    );

    expect(() =>
      decryptWebhook({ secretHex: WEBHOOK_SECRET_HEX, headers: lowered, body }),
    ).not.toThrow();
  });

  it("rejects a payload encrypted with a different key", () => {
    // Someone who has seen the endpoint URL but not the key.
    const attackerKey = randomBytes(32).toString("hex");
    const { body, headers } = encryptWebhook(paymentSuccessful, { secretHex: attackerKey });

    expect(() => decryptWebhook({ secretHex: WEBHOOK_SECRET_HEX, headers, body })).toThrow(
      /failed authentication/,
    );
  });

  it("rejects a tampered ciphertext", () => {
    // Change one byte of the amount and the GCM tag stops matching.
    const { body, headers } = encryptWebhook(paymentSuccessful);
    const tampered = `${body.slice(0, -2)}${body.slice(-2) === "ff" ? "ee" : "ff"}`;

    expect(() =>
      decryptWebhook({ secretHex: WEBHOOK_SECRET_HEX, headers, body: tampered }),
    ).toThrow(/failed authentication/);
  });

  it("rejects a valid ciphertext with someone else's authentication tag", () => {
    const first = encryptWebhook(paymentSuccessful);
    const second = encryptWebhook({ ...paymentSuccessful, amount: "1.00" });

    expect(() =>
      decryptWebhook({
        secretHex: WEBHOOK_SECRET_HEX,
        headers: {
          ...first.headers,
          "X-Authentication-Tag": second.headers["X-Authentication-Tag"],
        },
        body: first.body,
      }),
    ).toThrow(/failed authentication/);
  });

  it("rejects a replayed IV paired with a different body", () => {
    const iv = randomBytes(16);
    const genuine = encryptWebhook(paymentSuccessful, { ivBytes: iv });
    const forged = encryptWebhook({ ...paymentSuccessful, amount: "1.00" }, { ivBytes: iv });

    expect(() =>
      decryptWebhook({
        secretHex: WEBHOOK_SECRET_HEX,
        headers: genuine.headers,
        body: forged.body,
      }),
    ).toThrow(/failed authentication/);
  });

  it.each([
    ["missing IV", { "X-Authentication-Tag": "aa".repeat(16) }],
    ["missing tag", { "X-Initialization-Vector": "bb".repeat(16) }],
    ["empty headers", {}],
  ])("rejects a webhook with %s", (_label, headers) => {
    expect(() => decryptWebhook({ secretHex: WEBHOOK_SECRET_HEX, headers, body: "aabb" })).toThrow(
      PaymentGatewayError,
    );
  });

  it("rejects non-hex headers rather than crashing on them", () => {
    expect(() =>
      decryptWebhook({
        secretHex: WEBHOOK_SECRET_HEX,
        headers: { "X-Initialization-Vector": "not-hex", "X-Authentication-Tag": "aa".repeat(16) },
        body: "aabb",
      }),
    ).toThrow(/not valid hex/);
  });

  it("rejects a plaintext body that never went through encryption", () => {
    // The naive attack: just POST the JSON.
    expect(() =>
      decryptWebhook({
        secretHex: WEBHOOK_SECRET_HEX,
        headers: {
          "X-Initialization-Vector": randomBytes(16).toString("hex"),
          "X-Authentication-Tag": randomBytes(16).toString("hex"),
        },
        body: JSON.stringify(paymentSuccessful),
      }),
    ).toThrow(PaymentGatewayError);
  });

  it("reports a misconfigured key length distinctly from a forged payload", () => {
    // A 16-byte key is a deployment mistake, not an attack, and the two need
    // very different responses.
    const { body, headers } = encryptWebhook(paymentSuccessful);
    expect(() => decryptWebhook({ secretHex: "aa".repeat(16), headers, body })).toThrow(
      /must be 32 bytes/,
    );
  });

  it("accepts a Uint8Array body as well as a string", () => {
    const { body, headers } = encryptWebhook(paymentSuccessful);
    const bytes = new TextEncoder().encode(body);

    expect(() =>
      decryptWebhook({ secretHex: WEBHOOK_SECRET_HEX, headers, body: bytes }),
    ).not.toThrow();
  });
});

describe("signaturesMatch", () => {
  it("matches identical signatures", () => {
    expect(signaturesMatch("abc123", "abc123")).toBe(true);
  });

  it("rejects a different or truncated signature", () => {
    expect(signaturesMatch("abc123", "abc124")).toBe(false);
    expect(signaturesMatch("abc123", "abc")).toBe(false);
    expect(signaturesMatch("abc123", "")).toBe(false);
  });
});
