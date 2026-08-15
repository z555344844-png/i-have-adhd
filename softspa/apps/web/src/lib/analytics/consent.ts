/**
 * Consent state.
 *
 * PDPL requires informed, specific consent before non-essential processing,
 * and it must be as easy to withdraw as to give. Two consequences the code
 * has to honour:
 *
 *   1. Analytics and marketing tags do not load until consent exists. Loading
 *      them and "respecting consent" afterwards is not consent.
 *   2. The default when a visitor has never chosen is DENIED, not granted.
 */

export const CONSENT_COOKIE = "softspa_consent";
export const CONSENT_VERSION = 1;

export interface ConsentState {
  version: number;
  essential: true;
  analytics: boolean;
  marketing: boolean;
  /** ISO timestamp — PDPL requires the time consent was captured. */
  decidedAt: string;
}

export const DENIED: ConsentState = {
  version: CONSENT_VERSION,
  essential: true,
  analytics: false,
  marketing: false,
  decidedAt: "",
};

export function grantAll(now: Date = new Date()): ConsentState {
  return {
    version: CONSENT_VERSION,
    essential: true,
    analytics: true,
    marketing: true,
    decidedAt: now.toISOString(),
  };
}

export function essentialOnly(now: Date = new Date()): ConsentState {
  return {
    version: CONSENT_VERSION,
    essential: true,
    analytics: false,
    marketing: false,
    decidedAt: now.toISOString(),
  };
}

export function serializeConsent(state: ConsentState): string {
  return encodeURIComponent(JSON.stringify(state));
}

/**
 * Parse whatever is in the cookie. Anything unrecognised — corrupted, forged,
 * or written by an older version whose categories differ — resolves to
 * denied, so a bad cookie can never widen permissions.
 */
export function parseConsent(raw: string | undefined | null): ConsentState | null {
  if (!raw) return null;

  try {
    const parsed: unknown = JSON.parse(decodeURIComponent(raw));
    if (typeof parsed !== "object" || parsed === null) return null;

    const candidate = parsed as Record<string, unknown>;
    if (candidate.version !== CONSENT_VERSION) return null;
    if (typeof candidate.analytics !== "boolean") return null;
    if (typeof candidate.marketing !== "boolean") return null;
    if (typeof candidate.decidedAt !== "string" || candidate.decidedAt === "") return null;

    return {
      version: CONSENT_VERSION,
      essential: true,
      analytics: candidate.analytics,
      marketing: candidate.marketing,
      decidedAt: candidate.decidedAt,
    };
  } catch {
    return null;
  }
}

export function hasDecided(state: ConsentState | null): boolean {
  return state !== null;
}

/** Cookie attributes. `SameSite=Lax` so the banner survives a return visit. */
export function consentCookieAttributes(isSecure: boolean): string {
  const parts = [
    "Path=/",
    "SameSite=Lax",
    // One year, then we ask again — indefinite consent is not consent.
    `Max-Age=${60 * 60 * 24 * 365}`,
  ];
  if (isSecure) parts.push("Secure");
  return parts.join("; ");
}
