import type { Branch } from "@softspa/core";
import { FixtureCatalogueSource } from "./fixtures";
import { OdooCatalogueSource, getOdooClient } from "./odoo-source";
import type { CatalogueSource } from "./source";

export * from "./source";
export { FixtureCatalogueSource } from "./fixtures";
export { OdooCatalogueSource, getOdooClient, resetOdooClient } from "./odoo-source";

let cached: CatalogueSource | undefined;

/**
 * Resolve the catalogue source for this environment.
 *
 * Odoo whenever it is configured, in every environment — a developer with
 * credentials should be looking at real data, not fixtures. Fixtures only
 * fill in when Odoo is absent, and only outside production.
 *
 * The production guard is deliberately duplicated inside
 * `FixtureCatalogueSource` itself. This is the single most important
 * invariant in the system and one check is one careless refactor away from
 * being deleted.
 */
export function getCatalogueSource(): CatalogueSource {
  if (cached) return cached;

  const client = getOdooClient();
  if (client) {
    cached = new OdooCatalogueSource(client);
    return cached;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "Odoo is not configured. The website must not serve services or prices " +
        "from anywhere else — set ODOO_URL, ODOO_DB, ODOO_USERNAME and ODOO_API_KEY.",
    );
  }

  cached = new FixtureCatalogueSource();
  return cached;
}

/** Test seam. */
export function setCatalogueSource(source: CatalogueSource | undefined): void {
  cached = source;
}

/**
 * True when the branches page may show unpublished branches as "opening
 * soon". Both real and fixture sources support it; the plain
 * `CatalogueSource` interface does not, because nothing else needs it.
 */
export function supportsUnpublishedBranches(
  source: CatalogueSource,
): source is CatalogueSource & { listAllBranches(): Promise<Branch[]> } {
  return typeof (source as { listAllBranches?: unknown }).listAllBranches === "function";
}
