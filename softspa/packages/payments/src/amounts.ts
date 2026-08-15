import { type Halalas, MoneyError } from "@softspa/core";

/**
 * Conversion between our integer halalas and the decimal strings gateways
 * want on the wire.
 *
 * This is the only place in the system where a money value becomes a decimal
 * string, and it is deliberately paranoid. HyperPay rejects an amount that is
 * not exactly two decimal places, and — worse — a float that arrives as
 * `349.99999999` gets truncated by the acquirer rather than rejected, so the
 * customer is charged a halala less than the invoice says and the day's
 * reconciliation is off by an amount nobody can find.
 */

/** `35000` → `"350.00"`. Always exactly two decimals, never exponential. */
export function halalasToGatewayAmount(halalas: Halalas): string {
  if (!Number.isInteger(halalas)) {
    throw new MoneyError(`Amount must be integer halalas, got ${halalas}`);
  }
  if (halalas < 0) {
    throw new MoneyError(`Amount must not be negative, got ${halalas}`);
  }
  if (!Number.isSafeInteger(halalas)) {
    throw new MoneyError(`Amount exceeds the safe integer range: ${halalas}`);
  }

  // String arithmetic, not division. `halalas / 100` reintroduces the float
  // this type exists to avoid.
  const whole = Math.floor(halalas / 100);
  const fraction = halalas % 100;
  return `${whole}.${String(fraction).padStart(2, "0")}`;
}

/**
 * `"350.00"` → `35000`.
 *
 * Rejects anything that is not a plain two-decimal amount rather than
 * coercing it. A gateway that starts sending `"3.5e2"` should break loudly,
 * not silently become 3 halalas.
 */
export function gatewayAmountToHalalas(amount: string | number): Halalas {
  const text = typeof amount === "number" ? amount.toFixed(2) : amount.trim();

  if (!/^\d+(\.\d{1,2})?$/.test(text)) {
    throw new MoneyError(`Unrecognised gateway amount: ${JSON.stringify(amount)}`);
  }

  const [whole = "0", fraction = ""] = text.split(".");
  const halalas = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));

  if (!Number.isSafeInteger(halalas)) {
    throw new MoneyError(`Gateway amount out of range: ${text}`);
  }

  return halalas;
}

/**
 * Whether the gateway captured what we asked for.
 *
 * Exact equality. There is no tolerance and there must not be one: a
 * "close enough" comparison is how a partial capture or a currency mix-up
 * gets accepted as full payment.
 */
export function amountsMatch(expected: Halalas, actual: Halalas | null): boolean {
  return actual !== null && expected === actual;
}
