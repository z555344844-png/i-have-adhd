import { AppError, type ErrorCode } from "@softspa/core";
import type { JsonRpcError } from "./transport";

/**
 * Translate an Odoo fault into something the rest of the system can act on.
 *
 * Odoo signals everything through the same `error` shape, distinguished only
 * by `data.name` — a fully-qualified Python exception class. Mapping those to
 * our error codes is what lets a caller tell "the slot is gone, offer another
 * time" apart from "Odoo is broken, stop retrying and page someone".
 */

const EXCEPTION_MAP: Record<string, ErrorCode> = {
  "odoo.exceptions.AccessDenied": "UNAUTHORIZED",
  "odoo.exceptions.AccessError": "FORBIDDEN",
  "odoo.exceptions.MissingError": "NOT_FOUND",
  "odoo.exceptions.ValidationError": "ODOO_REJECTED",
  "odoo.exceptions.UserError": "ODOO_REJECTED",
  "odoo.exceptions.RedirectWarning": "ODOO_REJECTED",
  "builtins.TypeError": "ODOO_REJECTED",
  "builtins.ValueError": "ODOO_REJECTED",
  "builtins.KeyError": "ODOO_REJECTED",
  // A serialisation failure means two transactions collided. It is the one
  // Odoo fault that is genuinely worth retrying as-is.
  "psycopg2.errors.SerializationFailure": "ODOO_UNAVAILABLE",
  "psycopg2.errors.LockNotAvailable": "ODOO_UNAVAILABLE",
  "psycopg2.OperationalError": "ODOO_UNAVAILABLE",
};

/**
 * Faults our `softspa_api` addon raises deliberately, carrying a marker in the
 * message so they survive Odoo's exception wrapping. These are expected
 * business outcomes, not incidents — a taken slot must never page anyone.
 */
const ADDON_MARKERS: [RegExp, ErrorCode][] = [
  [/SOFTSPA_SLOT_UNAVAILABLE/, "SLOT_UNAVAILABLE"],
  [/SOFTSPA_HOLD_EXPIRED/, "SLOT_HOLD_EXPIRED"],
  [/SOFTSPA_PRICE_CHANGED/, "PRICE_CHANGED"],
  [/SOFTSPA_DUPLICATE/, "DUPLICATE_REQUEST"],
  [/SOFTSPA_NOT_FOUND/, "NOT_FOUND"],
  [/SOFTSPA_UNAUTHORIZED/, "UNAUTHORIZED"],
];

export function faultToAppError(fault: JsonRpcError, context: Record<string, unknown> = {}) {
  const name = fault.data?.name ?? "";
  const message = fault.data?.message ?? fault.message ?? "Unknown Odoo error";

  for (const [marker, code] of ADDON_MARKERS) {
    if (marker.test(message) || marker.test(name)) {
      return new AppError(code, { detail: message, context });
    }
  }

  const code = EXCEPTION_MAP[name] ?? "ODOO_REJECTED";

  return new AppError(code, {
    // `debug` holds the full Python traceback. It is useful and it must never
    // reach a customer — AppError keeps detail server-side.
    detail: `${name || "OdooError"}: ${message}`,
    context: { ...context, exceptionName: name },
  });
}

/**
 * Whether re-issuing the identical call could plausibly succeed.
 *
 * Deliberately narrow. Retrying a `UserError` just produces the same
 * `UserError` more expensively, and retrying a write that may have partly
 * applied is how a customer gets booked twice. Only transaction-level
 * conflicts qualify.
 */
export function isRetryableFault(fault: JsonRpcError): boolean {
  const name = fault.data?.name ?? "";
  const message = fault.data?.message ?? fault.message ?? "";

  if (ADDON_MARKERS.some(([marker]) => marker.test(message) || marker.test(name))) {
    return false;
  }

  return (
    name.startsWith("psycopg2") ||
    /SerializationFailure|LockNotAvailable|deadlock detected|could not serialize|concurrent update/i.test(
      message,
    )
  );
}
