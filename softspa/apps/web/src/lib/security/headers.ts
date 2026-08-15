/**
 * Security headers, in one place so they can be asserted by a test rather
 * than trusted to a deploy config nobody reads.
 *
 * The CSP is nonce-based. `unsafe-inline` for scripts is deliberately absent —
 * once it's there for one analytics snippet it never leaves, and it defeats
 * the point of having a policy at all.
 */

export interface CspOptions {
  nonce: string;
  /** Odoo origin, for service imagery served from the ERP. */
  odooOrigin?: string | undefined;
  /**
   * Payment gateway origin. Card details are collected inside the gateway's
   * own iframe, which keeps them off our origin entirely — but the widget
   * script and its frame have to be allowed through.
   *
   * Scoped to one exact origin, never a wildcard: the whole value of the
   * arrangement is that only the gateway can render inside our checkout.
   */
  paymentOrigin?: string | undefined;
  /** Relaxes `upgrade-insecure-requests` and allows ws: for HMR. */
  isDevelopment?: boolean;
}

export function buildCsp({
  nonce,
  odooOrigin,
  paymentOrigin,
  isDevelopment = false,
}: CspOptions): string {
  const imgSources = ["'self'", "data:", "blob:"];
  if (odooOrigin) imgSources.push(odooOrigin);
  if (paymentOrigin) imgSources.push(paymentOrigin);

  const connectSources = ["'self'"];
  if (odooOrigin) connectSources.push(odooOrigin);
  if (paymentOrigin) connectSources.push(paymentOrigin);
  if (isDevelopment) connectSources.push("ws:", "wss:");

  const frameSources = ["'self'"];
  if (paymentOrigin) frameSources.push(paymentOrigin);

  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    // `strict-dynamic` lets a nonced loader pull in what it needs without us
    // maintaining a host allowlist that goes stale.
    "script-src": [
      "'self'",
      `'nonce-${nonce}'`,
      "'strict-dynamic'",
      ...(paymentOrigin ? [paymentOrigin] : []),
      ...(isDevelopment ? ["'unsafe-eval'"] : []),
    ],
    // Styles still need 'unsafe-inline': Next.js injects inline <style> for
    // critical CSS and there is no nonce hook for it. Style injection is a
    // far smaller risk surface than script injection.
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": imgSources,
    "font-src": ["'self'", "data:"],
    "connect-src": connectSources,
    "frame-src": frameSources,
    "frame-ancestors": ["'none'"],
    // The gateway widget posts its form to the gateway before redirecting
    // back to us, so its origin has to be allowed here too.
    "form-action": paymentOrigin ? ["'self'", paymentOrigin] : ["'self'"],
    "base-uri": ["'self'"],
    "object-src": ["'none'"],
    "worker-src": ["'self'", "blob:"],
    "manifest-src": ["'self'"],
  };

  const serialized = Object.entries(directives)
    .map(([key, values]) => `${key} ${values.join(" ")}`)
    .join("; ");

  return isDevelopment ? serialized : `${serialized}; upgrade-insecure-requests`;
}

/**
 * Headers that do not depend on the request. HSTS is set here rather than at
 * the load balancer so it survives a change of hosting provider — an easy
 * thing to lose in a migration.
 */
export function staticSecurityHeaders(
  isDevelopment = false,
  paymentOrigin?: string,
): Record<string, string> {
  const headers: Record<string, string> = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    // No feature on this site needs a camera, a microphone, or the user's
    // location. Geolocation is denied even for branch directions — we link
    // to a map instead of reading the visitor's position.
    "Permissions-Policy": [
      "camera=()",
      "microphone=()",
      "geolocation=()",
      "interest-cohort=()",
      // Apple Pay and the Payment Request API need this on our own origin
      // and on the gateway's iframe.
      paymentOrigin ? `payment=(self "${paymentOrigin}")` : "payment=(self)",
    ].join(", "),
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
    "X-DNS-Prefetch-Control": "on",
  };

  if (!isDevelopment) {
    headers["Strict-Transport-Security"] = "max-age=63072000; includeSubDomains; preload";
  }

  return headers;
}

/**
 * A fresh nonce per request. Reusing one across requests, or deriving it from
 * anything predictable, makes the policy decorative.
 */
export function generateNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}
