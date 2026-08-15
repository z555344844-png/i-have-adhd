import "server-only";

import type { Branch, Service } from "@softspa/core";
import { BranchRepository, CatalogueRepository, OdooClient } from "@softspa/odoo";
import type { CatalogueSource } from "./source";

/**
 * The real catalogue, read from Odoo.
 *
 * `server-only` at the top is load-bearing: this module holds the Odoo API
 * key, and an accidental import from a client component would ship it to the
 * browser. The import fails the build instead.
 *
 * Caching is per-request only (React `cache`), not across requests. The
 * booking flow re-reads prices from Odoo at confirmation regardless, so a
 * short cache here would buy little and risk showing a price that has moved.
 * If Odoo load becomes a problem the right fix is a Redis read-through cache
 * with webhook invalidation, not a longer TTL.
 */
export class OdooCatalogueSource implements CatalogueSource {
  private readonly branches: BranchRepository;
  private readonly catalogue: CatalogueRepository;

  constructor(private readonly client: OdooClient) {
    this.branches = new BranchRepository(client);
    this.catalogue = new CatalogueRepository(client);
  }

  async listBranches(): Promise<Branch[]> {
    return this.branches.list({ publishedOnly: true });
  }

  /** Includes unpublished branches, shown as "opening soon". */
  async listAllBranches(): Promise<Branch[]> {
    return this.branches.list({ publishedOnly: false });
  }

  async listServices(options: { branchId?: number } = {}): Promise<Service[]> {
    const services = await this.catalogue.listServices(
      options.branchId === undefined ? {} : { branchId: options.branchId },
    );

    // A service with no appointment type cannot be booked, and Odoo's own
    // constraint blocks publishing one — but a database edited directly, or
    // a record predating the addon, can still reach here. Showing a Book
    // button that cannot work is worse than not listing the service.
    return services.filter((service) => service.appointmentTypeId !== null);
  }

  async getBranchBySlug(slug: string): Promise<Branch | null> {
    return this.branches.findBySlug(slug);
  }

  async getServiceById(id: number): Promise<Service | null> {
    return this.catalogue.findById(id);
  }

  /** The price the booking is quoted at, resolved through the branch pricelist. */
  async priceFor(serviceId: number, branchId: number) {
    return this.catalogue.priceFor(serviceId, branchId);
  }
}

let cachedClient: OdooClient | undefined;

/**
 * Build the Odoo client from the environment, or return undefined when Odoo
 * is not configured — which is the normal state in local development before
 * anyone has credentials.
 */
export function getOdooClient(): OdooClient | undefined {
  if (cachedClient) return cachedClient;

  const url = process.env.ODOO_URL;
  const db = process.env.ODOO_DB;
  const username = process.env.ODOO_USERNAME;
  const apiKey = process.env.ODOO_API_KEY;

  if (!url || !db || !username || !apiKey) return undefined;

  cachedClient = new OdooClient({
    url,
    db,
    username,
    apiKey,
    timeoutMs: Number(process.env.ODOO_TIMEOUT_MS ?? 15_000),
    logger: {
      debug: () => {},
      // Never log the payload — service names are fine, customer data is not,
      // and it is not worth auditing which is which on every call.
      warn: (message, fields) => console.warn(`[odoo] ${message}`, fields),
      error: (message, fields) => console.error(`[odoo] ${message}`, fields),
    },
  });

  return cachedClient;
}

/** Test seam — drops the memoised client. */
export function resetOdooClient(): void {
  cachedClient = undefined;
}
