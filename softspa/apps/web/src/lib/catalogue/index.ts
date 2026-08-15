import { FixtureCatalogueSource } from "./fixtures";
import type { CatalogueSource } from "./source";

export * from "./source";
export { FixtureCatalogueSource } from "./fixtures";

let cached: CatalogueSource | undefined;

/**
 * Resolve the catalogue source for this environment.
 *
 * Module 2 replaces the fixture branch with the Odoo-backed source. The
 * production guard is deliberately here as well as inside the fixture class —
 * this is the single most important invariant in the system, and one check is
 * one refactor away from being deleted.
 */
export function getCatalogueSource(): CatalogueSource {
  if (cached) return cached;

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "No catalogue source is configured. The Odoo-backed source arrives in module 2; " +
        "the website must not serve prices from anywhere else.",
    );
  }

  cached = new FixtureCatalogueSource();
  return cached;
}

/** Test seam. */
export function setCatalogueSource(source: CatalogueSource | undefined): void {
  cached = source;
}
