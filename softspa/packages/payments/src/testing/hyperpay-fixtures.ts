import { createCipheriv, randomBytes } from "node:crypto";

/**
 * HyperPay wire payloads.
 *
 * ⚠️  Hand-authored from the HyperPay / OPPWA integration documentation, not
 * captured from Soft Spa's own merchant account. Replace them with real
 * recordings once sandbox credentials exist — the contract tests will name
 * exactly which field differs.
 *
 * The result codes are the published ones and are the part most worth
 * trusting; the surrounding envelope is the part most likely to differ.
 */

export const checkoutCreated = {
  id: "8ac7a4a1234567890123456789012345",
  ndc: "8ac7a4a1234567890123456789012345.uat01-vm-tx03",
  timestamp: "2026-08-15 07:00:00+0000",
  result: {
    code: "000.200.100",
    description: "successfully created checkout",
  },
};

export const paymentSuccessful = {
  id: "8ac7a4aPAYMENT0000000000000000001",
  paymentType: "DB",
  paymentBrand: "MADA",
  amount: "350.00",
  currency: "SAR",
  descriptor: "SOFT SPA",
  merchantTransactionId: "SS-2026-000123",
  result: {
    code: "000.100.110",
    description: "Request successfully processed in 'Merchant in Integrator Test Mode'",
  },
  card: { bin: "588845", last4Digits: "1234", holder: "NOURA A" },
  timestamp: "2026-08-15 07:03:11+0000",
};

export const paymentDeclined = {
  id: "8ac7a4aPAYMENT0000000000000000002",
  paymentType: "DB",
  paymentBrand: "VISA",
  amount: "350.00",
  currency: "SAR",
  merchantTransactionId: "SS-2026-000124",
  result: { code: "800.100.151", description: "transaction declined (invalid card)" },
  timestamp: "2026-08-15 07:05:00+0000",
};

export const paymentPending = {
  id: "8ac7a4aPAYMENT0000000000000000003",
  paymentType: "DB",
  paymentBrand: "VISA",
  amount: "350.00",
  currency: "SAR",
  merchantTransactionId: "SS-2026-000125",
  result: { code: "000.200.000", description: "transaction pending" },
  timestamp: "2026-08-15 07:06:00+0000",
};

/** A capture for less than we asked — the case that must never pass silently. */
export const paymentShort = {
  ...paymentSuccessful,
  id: "8ac7a4aPAYMENT0000000000000000004",
  amount: "300.00",
  merchantTransactionId: "SS-2026-000126",
};

export const checkoutRejected = {
  id: "",
  result: {
    code: "200.300.404",
    description: "invalid or missing parameter",
  },
};

/** 32 bytes, hex — the shape of a real HyperPay notification key. */
export const WEBHOOK_SECRET_HEX =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

export interface EncryptedWebhook {
  body: string;
  headers: Record<string, string>;
}

/**
 * Encrypt a payload the way HyperPay does, so webhook tests exercise the real
 * decryption path rather than a stub.
 */
export function encryptWebhook(
  payload: unknown,
  options: { secretHex?: string; ivBytes?: Buffer } = {},
): EncryptedWebhook {
  const key = Buffer.from(options.secretHex ?? WEBHOOK_SECRET_HEX, "hex");
  const iv = options.ivBytes ?? randomBytes(16);

  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(payload), "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return {
    body: ciphertext.toString("hex"),
    headers: {
      "X-Initialization-Vector": iv.toString("hex"),
      "X-Authentication-Tag": tag.toString("hex"),
      "Content-Type": "application/json",
    },
  };
}

/** The `{ type, payload }` envelope newer HyperPay configurations send. */
export function webhookEnvelope(transaction: unknown, type = "PAYMENT") {
  return { type, payload: transaction };
}
