import { afterEach, describe, expect, it, vi } from "vitest";
import { FixtureCatalogueSource } from "./fixtures";
import {
  OdooCatalogueSource,
  getCatalogueSource,
  resetOdooClient,
  setCatalogueSource,
} from "./index";
import { loadCatalogue } from "./source";

afterEach(() => {
  vi.unstubAllEnvs();
  setCatalogueSource(undefined);
  resetOdooClient();
});

describe("the source-of-truth guard", () => {
  /**
   * This is the most important test in the module. The brief's hardest
   * requirement is that a price never comes from anywhere but Odoo, and the
   * fixtures are the one place in the repo where a fake price exists.
   */
  it("refuses to construct fixtures in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(() => new FixtureCatalogueSource()).toThrow(/never run in production/);
  });

  it("refuses to resolve any source in production when Odoo is not configured", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ODOO_URL", "");
    resetOdooClient();
    expect(() => getCatalogueSource()).toThrow(/must not serve services or prices/);
  });

  it("uses Odoo, not fixtures, as soon as Odoo is configured", () => {
    // A developer with credentials should be looking at real data. Fixtures
    // are the fallback, never the preference.
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("ODOO_URL", "https://softspa.odoo.com");
    vi.stubEnv("ODOO_DB", "softspa");
    vi.stubEnv("ODOO_USERNAME", "integration@softspa.sa");
    vi.stubEnv("ODOO_API_KEY", "key-000000000000000000");
    resetOdooClient();

    expect(getCatalogueSource()).toBeInstanceOf(OdooCatalogueSource);
  });

  it("falls back to fixtures in development when Odoo is absent", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("ODOO_URL", "");
    resetOdooClient();
    expect(getCatalogueSource()).toBeInstanceOf(FixtureCatalogueSource);
  });
});

describe("FixtureCatalogueSource", () => {
  const source = new FixtureCatalogueSource();

  it("lists only published branches by default", async () => {
    const branches = await source.listBranches();
    expect(branches.every((branch) => branch.published)).toBe(true);
    expect(branches).toHaveLength(2);
  });

  it("exposes the unpublished branch separately for the 'opening soon' card", async () => {
    const all = await source.listAllBranches();
    expect(all).toHaveLength(3);
    expect(all.filter((branch) => !branch.published)).toHaveLength(1);
  });

  it("filters services by branch", async () => {
    const madinah = await source.listServices({ branchId: 1 });
    const riyadh = await source.listServices({ branchId: 2 });

    // Manicure/pedicure is Riyadh-only in the fixtures, so the two branches
    // must not return the same list — a filter that silently does nothing is
    // the bug this catches.
    expect(riyadh.length).toBeGreaterThan(madinah.length);
    expect(madinah.every((service) => service.branchIds.includes(1))).toBe(true);
  });

  it("prices everything in integer halalas", async () => {
    for (const service of await source.listServices()) {
      expect(Number.isInteger(service.priceHalalas)).toBe(true);
      expect(service.priceHalalas).toBeGreaterThan(0);
    }
  });

  it("includes a package with no category, which Odoo permits", async () => {
    const services = await source.listServices();
    expect(
      services.some((service) => service.kind === "package" && service.category === null),
    ).toBe(true);
  });

  it("returns null rather than throwing for an unknown id", async () => {
    expect(await source.getServiceById(999_999)).toBeNull();
    expect(await source.getBranchBySlug("nowhere")).toBeNull();
  });
});

describe("loadCatalogue", () => {
  it("distinguishes an empty catalogue from an unreachable one", async () => {
    // Rendering "no services available" during an Odoo outage tells the
    // customer something false. These must be different states.
    expect(await loadCatalogue(async () => [])).toEqual({ status: "empty" });
    expect(
      await loadCatalogue(async () => {
        throw new Error("ECONNREFUSED");
      }),
    ).toEqual({ status: "unavailable" });
  });

  it("passes data through on success", async () => {
    expect(await loadCatalogue(async () => [1, 2])).toEqual({ status: "ok", data: [1, 2] });
  });
});
