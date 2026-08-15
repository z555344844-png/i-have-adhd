/**
 * Money is always integer halalas. Floats are never allowed to touch an amount
 * anywhere in this system — 0.1 + 0.2 problems in a VAT calculation become
 * ZATCA problems.
 *
 * The authoritative amount for any transaction always comes from Odoo. These
 * helpers exist for display, for reconciling what Odoo returned against what a
 * gateway charged, and for the arithmetic in reports.
 */

import { localeTag, type Locale } from "./locale.js";

export const CURRENCY = "SAR" as const;
export type Currency = typeof CURRENCY;

/** An amount in halalas. 1 SAR = 100 halalas. */
export type Halalas = number;

export class MoneyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MoneyError";
  }
}

function assertHalalas(value: number, label: string): asserts value is Halalas {
  if (!Number.isFinite(value) || !Number.isInteger(value)) {
    throw new MoneyError(`${label} must be an integer number of halalas, got ${value}`);
  }
  if (!Number.isSafeInteger(value)) {
    throw new MoneyError(`${label} exceeds the safe integer range`);
  }
}

/**
 * Convert a decimal SAR value — typically a float that arrived from Odoo's
 * JSON-RPC — into halalas, rounding half away from zero the way accounting
 * expects rather than the way IEEE-754 does.
 */
export function sarToHalalas(sar: number): Halalas {
  if (!Number.isFinite(sar)) {
    throw new MoneyError(`Cannot convert non-finite value ${sar} to halalas`);
  }
  const scaled = sar * 100;
  const rounded = scaled < 0 ? -Math.round(-scaled) : Math.round(scaled);
  assertHalalas(rounded, "amount");
  return rounded;
}

export function halalasToSar(halalas: Halalas): number {
  assertHalalas(halalas, "amount");
  return halalas / 100;
}

export function addHalalas(...amounts: Halalas[]): Halalas {
  let total = 0;
  for (const amount of amounts) {
    assertHalalas(amount, "amount");
    total += amount;
  }
  assertHalalas(total, "total");
  return total;
}

export function subtractHalalas(a: Halalas, b: Halalas): Halalas {
  assertHalalas(a, "minuend");
  assertHalalas(b, "subtrahend");
  return a - b;
}

/**
 * Multiply an amount by a quantity. Quantity must be a whole number — we do
 * not sell fractional treatments, and allowing a float here is how rounding
 * drift gets in.
 */
export function multiplyHalalas(amount: Halalas, quantity: number): Halalas {
  assertHalalas(amount, "amount");
  if (!Number.isInteger(quantity) || quantity < 0) {
    throw new MoneyError(`Quantity must be a non-negative integer, got ${quantity}`);
  }
  const result = amount * quantity;
  assertHalalas(result, "product");
  return result;
}

/** Saudi VAT rate, as a percentage. */
export const VAT_RATE_PERCENT = 15;

/**
 * Split a VAT-inclusive amount into net and tax. Prices in Odoo are
 * VAT-inclusive (assumption #6), so this is the direction we actually need:
 * given the displayed price, what is the tax component?
 *
 * The net is derived first and the tax is the remainder, so net + tax always
 * reconstructs the gross exactly with no lost halala.
 */
export function splitVatInclusive(gross: Halalas): { net: Halalas; vat: Halalas; gross: Halalas } {
  assertHalalas(gross, "gross");
  const net = Math.round(gross / (1 + VAT_RATE_PERCENT / 100));
  return { net, vat: gross - net, gross };
}

/** Add VAT to a net amount, for the case where Odoo is configured tax-exclusive. */
export function addVatExclusive(net: Halalas): { net: Halalas; vat: Halalas; gross: Halalas } {
  assertHalalas(net, "net");
  const vat = Math.round((net * VAT_RATE_PERCENT) / 100);
  return { net, vat, gross: net + vat };
}

/**
 * Format for display. Arabic uses Arabic-Indic digits by default in ar-SA,
 * which is correct for the brand — Soft Spa's Arabic surfaces should look
 * Arabic, not like an English page with translated labels.
 */
export function formatMoney(halalas: Halalas, locale: Locale): string {
  assertHalalas(halalas, "amount");
  return new Intl.NumberFormat(localeTag[locale], {
    style: "currency",
    currency: CURRENCY,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(halalasToSar(halalas));
}
