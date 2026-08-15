import "server-only";

import { SoftSpaAddonClient } from "@softspa/odoo";

/**
 * The addon client, built from the environment.
 *
 * Returns undefined when the addon is not configured, which is the normal
 * state before Odoo credentials exist. Callers must handle that rather than
 * assume booking is available — a Book button that throws is worse than one
 * that explains itself.
 */
let cached: SoftSpaAddonClient | undefined;

export function getAddonClient(): SoftSpaAddonClient | undefined {
  if (cached) return cached;

  const url = process.env.ODOO_URL;
  const addonKey = process.env.ODOO_ADDON_KEY;
  if (!url || !addonKey) return undefined;

  cached = new SoftSpaAddonClient({
    url,
    addonKey,
    timeoutMs: Number(process.env.ODOO_TIMEOUT_MS ?? 15_000),
  });
  return cached;
}

export function resetAddonClient(): void {
  cached = undefined;
}

export function isBookingConfigured(): boolean {
  return getAddonClient() !== undefined;
}
