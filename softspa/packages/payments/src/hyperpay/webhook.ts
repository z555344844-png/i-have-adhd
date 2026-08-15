import { createDecipheriv, timingSafeEqual } from "node:crypto";
import { PaymentGatewayError } from "../gateway";

/**
 * HyperPay webhook decryption.
 *
 * HyperPay does not sign its notifications — it **encrypts** them, with
 * AES-256-GCM, using a key issued in the merchant portal. That makes
 * decryption itself the authentication step: only someone holding the key
 * can produce a payload that decrypts and passes the GCM authentication tag.
 *
 * Which is why the failure path here is absolute. This endpoint is a public
 * URL whose entire job is to say "this person paid". Accepting anything that
 * does not decrypt turns it into an endpoint that hands out free treatments.
 *
 * Wire format:
 *   X-Initialization-Vector  hex, 12 or 16 bytes
 *   X-Authentication-Tag     hex, 16 bytes
 *   body                     hex-encoded ciphertext
 */

const IV_HEADER = "x-initialization-vector";
const TAG_HEADER = "x-authentication-tag";

export interface DecryptOptions {
  /** The notification key from the HyperPay portal, hex-encoded (32 bytes). */
  secretHex: string;
  headers: Record<string, string | undefined>;
  body: Uint8Array | string;
}

function headerValue(headers: Record<string, string | undefined>, name: string): string {
  // Header names are case-insensitive, and every proxy normalises them
  // differently. Looking up the exact case is a bug that only shows up in
  // production behind a different load balancer.
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === name && typeof value === "string" && value !== "") {
      return value;
    }
  }
  throw new PaymentGatewayError(`Webhook is missing the ${name} header`, {
    code: "WEBHOOK_MALFORMED",
    retryable: false,
  });
}

function fromHex(value: string, label: string): Buffer {
  const cleaned = value.trim();
  if (!/^[0-9a-fA-F]+$/.test(cleaned) || cleaned.length % 2 !== 0) {
    throw new PaymentGatewayError(`Webhook ${label} is not valid hex`, {
      code: "WEBHOOK_MALFORMED",
      retryable: false,
    });
  }
  return Buffer.from(cleaned, "hex");
}

/**
 * Decrypt and parse. Throws on anything that does not authenticate.
 *
 * Returns the parsed JSON payload; the caller maps it to a `PaymentResult`.
 */
export function decryptWebhook({ secretHex, headers, body }: DecryptOptions): unknown {
  const key = fromHex(secretHex, "secret");
  if (key.length !== 32) {
    // A wrong-length key is a configuration error, and it must surface at the
    // first webhook rather than as a mysterious decryption failure.
    throw new PaymentGatewayError(
      `HyperPay notification key must be 32 bytes (64 hex chars), got ${key.length}`,
      { code: "WEBHOOK_MISCONFIGURED", retryable: false },
    );
  }

  const iv = fromHex(headerValue(headers, IV_HEADER), "initialization vector");
  const tag = fromHex(headerValue(headers, TAG_HEADER), "authentication tag");
  const ciphertext = fromHex(
    typeof body === "string" ? body : Buffer.from(body).toString("utf8"),
    "body",
  );

  let plaintext: string;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    plaintext = decipher.update(ciphertext, undefined, "utf8") + decipher.final("utf8");
  } catch (error) {
    // GCM's final() throws when the tag does not match — i.e. the payload was
    // forged or tampered with. This is the security boundary; there is no
    // "try anyway" branch.
    throw new PaymentGatewayError("Webhook failed authentication and was discarded", {
      code: "WEBHOOK_UNAUTHENTIC",
      retryable: false,
      cause: error,
    });
  }

  try {
    return JSON.parse(plaintext) as unknown;
  } catch (error) {
    throw new PaymentGatewayError("Webhook decrypted but was not JSON", {
      code: "WEBHOOK_MALFORMED",
      retryable: false,
      cause: error,
    });
  }
}

/**
 * Constant-time comparison, for any gateway that signs rather than encrypts.
 *
 * Kept here so a future Moyasar or Tap adapter has it to hand: a plain `===`
 * on a signature returns faster the earlier it finds a mismatching byte,
 * which leaks the signature one byte at a time.
 */
export function signaturesMatch(expected: string, actual: string): boolean {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(actual, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
