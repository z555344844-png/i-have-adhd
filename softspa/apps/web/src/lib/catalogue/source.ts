import type { Branch, Service } from "@softspa/core";

/**
 * The port the website reads the catalogue through.
 *
 * Module 2 supplies the real implementation, backed by Odoo. Until then a
 * fixture implementation serves local development so the UI can be built and
 * tested — but see `fixtures.ts`: it refuses to load in production, because a
 * fake price rendered to a customer is exactly the failure the "Odoo is the
 * source of truth" rule exists to prevent.
 *
 * Every method is async and may fail. Odoo being unreachable is a normal
 * operating condition, not an exception — the UI must have a state for it.
 */
export interface CatalogueSource {
  /** Published branches only. Ordering is Odoo's, not ours. */
  listBranches(): Promise<Branch[]>;

  /** Published services and packages, optionally narrowed to one branch. */
  listServices(options?: { branchId?: number }): Promise<Service[]>;

  getBranchBySlug(slug: string): Promise<Branch | null>;

  getServiceById(id: number): Promise<Service | null>;
}

/**
 * What the UI renders when Odoo can't be reached. Distinct from "no results":
 * an empty catalogue is a content problem, an unavailable catalogue is an
 * incident, and showing "no services available" during an outage tells the
 * customer something false.
 */
export type CatalogueResult<T> =
  { status: "ok"; data: T } | { status: "empty" } | { status: "unavailable" };

export async function loadCatalogue<T>(load: () => Promise<T[]>): Promise<CatalogueResult<T[]>> {
  try {
    const data = await load();
    return data.length > 0 ? { status: "ok", data } : { status: "empty" };
  } catch {
    // The error is logged by the source itself with full context; here we only
    // decide what the customer sees.
    return { status: "unavailable" };
  }
}

/**
 * Load from the catalogue, resolving the source *inside* the error boundary.
 *
 * Prefer this over `getCatalogueSource()` + `loadCatalogue()`. Resolving the
 * source can throw — the production guard does exactly that when Odoo is not
 * configured — and a throw at the top of a page render escapes to the error
 * boundary and 500s a marketing page instead of degrading to a message.
 *
 * This has already been the same bug twice. Taking the resolver as a
 * parameter makes it structurally impossible rather than a thing to remember.
 */
export async function loadFromCatalogue<T>(
  resolve: () => CatalogueSource,
  load: (source: CatalogueSource) => Promise<T[]>,
): Promise<CatalogueResult<T[]>> {
  return loadCatalogue(() => load(resolve()));
}
