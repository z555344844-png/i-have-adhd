import type { PaymentStatus } from "../gateway";

/**
 * HyperPay result codes.
 *
 * HyperPay (OPPWA) does not return a status. It returns a dotted numeric code
 * and expects the integrator to classify it with a set of published regular
 * expressions. Getting the classification wrong in the permissive direction
 * means treating a decline as a payment, so the ordering below matters:
 * **rejections are tested before successes**, and anything unmatched is
 * `unknown`, never `paid`.
 *
 * Source: HyperPay / OPPWA "Result Codes" reference.
 */

interface CodeRule {
  pattern: RegExp;
  status: PaymentStatus;
  retryable: boolean;
  label: string;
}

/**
 * Order is significant. The first match wins, and the rejection families are
 * listed first so a code that could be read two ways is read as a failure.
 */
const RULES: CodeRule[] = [
  {
    // Rejected by the risk system, the bank, or validation. Definitively not paid.
    pattern: /^(800\.[17]00|800\.800\.[123])/,
    status: "failed",
    retryable: false,
    label: "rejected by connector or bank",
  },
  {
    pattern: /^(900\.[1234]00|000\.400\.0[3-9]|000\.400\.[1-9][0-9])/,
    status: "unknown",
    // A communication error with the acquirer. The money may or may not have
    // moved; the only safe response is to ask the gateway, not to assume.
    retryable: true,
    label: "communication error — status must be re-queried",
  },
  {
    pattern: /^(600\.[23]|500\.[12]|800\.5|999\.|600\.1|800\.6)/,
    status: "failed",
    retryable: true,
    label: "system error",
  },
  {
    pattern: /^(800\.[52]|999\.|600\.1|800\.800\.[89])/,
    status: "failed",
    retryable: true,
    label: "temporary processing failure",
  },
  {
    pattern: /^(100\.39[765]|800\.400\.2)/,
    status: "failed",
    retryable: false,
    label: "3-D Secure failed or was abandoned",
  },
  {
    pattern: /^(100\.400\.[0-3]|100\.380\.100|100\.380\.11|100\.380\.4|100\.380\.5)/,
    status: "failed",
    retryable: false,
    label: "rejected by risk checks",
  },
  {
    pattern: /^(800\.[17]00|100\.400\.[5-9]|100\.400\.[1-4][0-9])/,
    status: "failed",
    retryable: false,
    label: "declined",
  },
  {
    pattern: /^(100\.[13]50)/,
    status: "refunded",
    retryable: false,
    label: "chargeback or refund related",
  },
  {
    // Validation and configuration errors: our fault, not the customer's.
    pattern: /^(200\.[123]|100\.[53][07]|800\.900|100\.[69]00\.500)/,
    status: "failed",
    retryable: false,
    label: "invalid request or configuration",
  },
  {
    // Still in progress — typically awaiting 3-D Secure.
    pattern: /^(000\.200)/,
    status: "pending",
    retryable: false,
    label: "transaction pending",
  },
  {
    pattern: /^(000\.400\.0[^3]|000\.400\.100)/,
    status: "paid",
    retryable: false,
    label: "successful, flagged for manual review",
  },
  {
    // The success families.
    pattern: /^(000\.000\.|000\.100\.1|000\.[36]|000\.400\.[1][12]0)/,
    status: "paid",
    retryable: false,
    label: "successful",
  },
];

export interface ClassifiedCode {
  status: PaymentStatus;
  retryable: boolean;
  label: string;
}

export function classifyResultCode(code: string | undefined | null): ClassifiedCode {
  if (!code || typeof code !== "string") {
    return {
      status: "unknown",
      retryable: true,
      label: "no result code returned",
    };
  }

  for (const rule of RULES) {
    if (rule.pattern.test(code)) {
      return { status: rule.status, retryable: rule.retryable, label: rule.label };
    }
  }

  // An unrecognised code is never a payment. If HyperPay adds a family we
  // have not seen, the booking lands in the needs-attention queue and a human
  // looks at it — which is the correct failure mode for money.
  return {
    status: "unknown",
    retryable: false,
    label: `unrecognised result code ${code}`,
  };
}

/** Convenience for the common question. */
export function isSuccessful(code: string | undefined | null): boolean {
  return classifyResultCode(code).status === "paid";
}
