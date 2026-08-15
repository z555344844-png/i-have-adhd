/**
 * Campaign attribution.
 *
 * A booking that came from a Snapchat ad has to be attributable to it, or the
 * marketing spend can't be judged. The UTM parameters are captured on first
 * landing and carried to the booking, where they are written onto the Odoo
 * record — attribution lives with the sale, not in a separate analytics silo
 * that disagrees with the ERP.
 *
 * First-touch wins. If a visitor arrives from an Instagram post, leaves, and
 * returns via Google a day later, the Instagram post created the demand.
 */

export const ATTRIBUTION_STORAGE_KEY = "softspa_attribution";

export interface Attribution {
  source: string | null;
  medium: string | null;
  campaign: string | null;
  content: string | null;
  term: string | null;
  /** The gclid/fbclid/ttclid style click identifier, if present. */
  clickId: string | null;
  landedAt: string;
  landingPath: string;
}

const UTM_KEYS = ["source", "medium", "campaign", "content", "term"] as const;
const CLICK_ID_PARAMS = ["gclid", "fbclid", "ttclid", "sccid", "msclkid"] as const;

/**
 * Anyone can put anything in a query string, and these values are echoed into
 * Odoo and into management reports. Strip control characters (which can forge
 * line breaks in a log or a report) and cap the length.
 */
// eslint-disable-next-line no-control-regex -- stripping control characters is the point
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/g;

function sanitize(value: string | null): string | null {
  if (value === null) return null;
  const cleaned = value.replace(CONTROL_CHARS, "").trim();
  if (cleaned === "") return null;
  return cleaned.slice(0, 200);
}

export function parseAttribution(url: URL, now: Date = new Date()): Attribution | null {
  const params = url.searchParams;

  const utm: Record<string, string | null> = {};
  for (const key of UTM_KEYS) {
    utm[key] = sanitize(params.get(`utm_${key}`));
  }

  let clickId: string | null = null;
  for (const param of CLICK_ID_PARAMS) {
    const value = sanitize(params.get(param));
    if (value !== null) {
      clickId = `${param}:${value}`;
      break;
    }
  }

  const hasAnything = Object.values(utm).some((v) => v !== null) || clickId !== null;
  if (!hasAnything) return null;

  return {
    source: utm.source ?? null,
    medium: utm.medium ?? null,
    campaign: utm.campaign ?? null,
    content: utm.content ?? null,
    term: utm.term ?? null,
    clickId,
    landedAt: now.toISOString(),
    landingPath: url.pathname,
  };
}

/**
 * Store only if nothing is stored yet — first touch. Returns whatever
 * attribution is now in effect.
 */
export function rememberAttribution(
  incoming: Attribution | null,
  storage: Pick<Storage, "getItem" | "setItem">,
): Attribution | null {
  const existingRaw = storage.getItem(ATTRIBUTION_STORAGE_KEY);
  if (existingRaw) {
    try {
      return JSON.parse(existingRaw) as Attribution;
    } catch {
      // Corrupted entry: fall through and overwrite with whatever we have.
    }
  }

  if (incoming === null) return null;
  storage.setItem(ATTRIBUTION_STORAGE_KEY, JSON.stringify(incoming));
  return incoming;
}

export function readAttribution(storage: Pick<Storage, "getItem">): Attribution | null {
  const raw = storage.getItem(ATTRIBUTION_STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Attribution;
  } catch {
    return null;
  }
}
