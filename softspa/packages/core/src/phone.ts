/**
 * The Saudi mobile number is the customer's identity across every surface:
 * the website login, the Odoo `res.partner` key, and the WhatsApp address.
 * If the same person normalises to two different strings, they get two
 * loyalty balances and their reminder goes to the wrong place. So this is
 * one function, used everywhere, with no local variants.
 *
 * Canonical form is E.164 without the leading `+`, e.g. `966501234567`,
 * because that is what the WhatsApp Cloud API expects as a recipient.
 */

export class PhoneError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PhoneError";
  }
}

const SAUDI_COUNTRY_CODE = "966";

/** Arabic-Indic and Eastern Arabic-Indic digits, which Saudi users do type. */
const DIGIT_MAP: Record<string, string> = {
  "٠": "0",
  "١": "1",
  "٢": "2",
  "٣": "3",
  "٤": "4",
  "٥": "5",
  "٦": "6",
  "٧": "7",
  "٨": "8",
  "٩": "9",
  "۰": "0",
  "۱": "1",
  "۲": "2",
  "۳": "3",
  "۴": "4",
  "۵": "5",
  "۶": "6",
  "۷": "7",
  "۸": "8",
  "۹": "9",
};

function toAsciiDigits(input: string): string {
  let out = "";
  for (const ch of input) {
    out += DIGIT_MAP[ch] ?? ch;
  }
  return out;
}

/**
 * Normalise any of the forms a Saudi customer might type into E.164.
 *
 * Accepts: `0501234567`, `501234567`, `966501234567`, `+966 50 123 4567`,
 * `00966501234567`, and the same with Arabic-Indic digits.
 *
 * Saudi mobile numbers are `5XXXXXXXX` — nine digits starting with 5.
 */
export function normalizeSaudiPhone(input: string): string {
  if (typeof input !== "string" || input.trim() === "") {
    throw new PhoneError("Phone number is required");
  }

  let digits = toAsciiDigits(input).replace(/[\s\-()._]/g, "");

  if (digits.startsWith("+")) digits = digits.slice(1);
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (!/^\d+$/.test(digits)) {
    throw new PhoneError("Phone number contains invalid characters");
  }

  // Strip the country code if present, so every branch below reasons about
  // the national number only.
  let national: string;
  if (digits.startsWith(SAUDI_COUNTRY_CODE)) {
    national = digits.slice(SAUDI_COUNTRY_CODE.length);
  } else if (digits.startsWith("0")) {
    national = digits.slice(1);
  } else {
    national = digits;
  }

  // A number written as 966 0 5X… — country code followed by the trunk zero.
  if (national.startsWith("0")) national = national.slice(1);

  if (!/^5\d{8}$/.test(national)) {
    throw new PhoneError("Not a valid Saudi mobile number — expected 9 digits starting with 5");
  }

  return SAUDI_COUNTRY_CODE + national;
}

export function isValidSaudiPhone(input: string): boolean {
  try {
    normalizeSaudiPhone(input);
    return true;
  } catch {
    return false;
  }
}

/** `+966 50 123 4567` — for display and for invoices. */
export function formatSaudiPhone(e164: string): string {
  const normalized = normalizeSaudiPhone(e164);
  const national = normalized.slice(SAUDI_COUNTRY_CODE.length);
  return `+${SAUDI_COUNTRY_CODE} ${national.slice(0, 2)} ${national.slice(2, 5)} ${national.slice(5)}`;
}

/**
 * Mask for logs and for any screen a staff member sees without needing the
 * full number. We never write a complete phone number to a log line.
 */
export function maskPhone(e164: string): string {
  const digits = toAsciiDigits(e164).replace(/\D/g, "");
  if (digits.length < 4) return "***";
  return `${"*".repeat(digits.length - 4)}${digits.slice(-4)}`;
}
