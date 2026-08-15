import { formatDuration, halalasToSar } from "@softspa/core";
import { describe, expect, it } from "vitest";
import { MODELS } from "../schema";
import { createTestClient } from "../testing/harness";
import { BranchRepository } from "./branches";
import { CatalogueRepository } from "./catalogue";

describe("BranchRepository", () => {
  it("projects a branch from both language reads", async () => {
    const { client } = createTestClient();
    const branches = await new BranchRepository(client).list({ publishedOnly: false });

    const madinah = branches.find((branch) => branch.id === 1);
    expect(madinah).toMatchObject({
      slug: "al-madinah",
      name: { ar: "سوفت سبا — المدينة المنورة", en: "Soft Spa — Al-Madinah" },
      city: { ar: "المدينة المنورة", en: "Al-Madinah" },
      published: true,
    });
  });

  it("filters to published branches by default", async () => {
    const { client, transport } = createTestClient();
    const branches = await new BranchRepository(client).list();

    expect(branches.map((branch) => branch.id)).toEqual([1, 2]);

    // The filter must be pushed into Odoo, not applied after fetching
    // everything — an unpublished branch should never cross the wire.
    const domain = transport.callsTo(MODELS.company, "search_read")[0]?.args?.[0];
    expect(domain).toEqual([["x_softspa_published", "=", true]]);
  });

  it("survives a branch whose text fields are Odoo's `false`", async () => {
    const { client } = createTestClient();
    const branches = await new BranchRepository(client).list({ publishedOnly: false });

    const north = branches.find((branch) => branch.id === 3);
    expect(north?.address).toEqual({ ar: "", en: "" });
    expect(north?.phone).toBe("");
    expect(north?.published).toBe(false);
  });

  it("derives a slug when the field has not been filled in", async () => {
    const { client } = createTestClient();
    const branches = await new BranchRepository(client).list({ publishedOnly: false });

    // Branch 3 has no configured slug; it must still be addressable.
    expect(branches.find((branch) => branch.id === 3)?.slug).toBe("soft-spa-north-riyadh");
  });

  it("reads coordinates from the company's partner", async () => {
    const { client } = createTestClient();
    const branches = await new BranchRepository(client).list();

    expect(branches.find((branch) => branch.id === 1)).toMatchObject({
      latitude: 24.4686,
      longitude: 39.6142,
    });
  });

  it("treats 0,0 as no coordinates rather than a pin in the Atlantic", async () => {
    // Odoo initialises partner_latitude/longitude to 0.0, which is a point
    // off the coast of Ghana. Rendering that on a map is worse than nothing.
    const { client } = createTestClient();
    const branches = await new BranchRepository(client).list({ publishedOnly: false });

    expect(branches.find((branch) => branch.id === 3)).toMatchObject({
      latitude: null,
      longitude: null,
    });
  });

  it("reads geo for every branch in one call, not one per branch", async () => {
    const { client, transport } = createTestClient();
    await new BranchRepository(client).list({ publishedOnly: false });

    // An N+1 against an ERP is not the same cost as an N+1 against Postgres.
    expect(transport.callsTo(MODELS.partner, "read")).toHaveLength(1);
  });
});

describe("CatalogueRepository", () => {
  it("projects services with bilingual names and integer prices", async () => {
    const { client } = createTestClient();
    const services = await new CatalogueRepository(client).listServices();

    const bath = services.find((service) => service.id === 101);
    expect(bath).toMatchObject({
      name: { ar: "حمّام مغربي", en: "Moroccan Bath" },
      priceHalalas: 35_000,
      durationMinutes: 60,
      published: true,
    });
    expect(Number.isInteger(bath?.priceHalalas)).toBe(true);
  });

  it("reads appointment_duration as hours, not minutes", async () => {
    // 1.5 in Odoo is ninety minutes. Read as minutes it becomes a
    // ninety-second slot, and the booking grid still looks plausible.
    const { client } = createTestClient();
    const services = await new CatalogueRepository(client).listServices();

    const massage = services.find((service) => service.id === 102);
    expect(massage?.durationMinutes).toBe(90);
    expect(formatDuration(massage?.durationMinutes ?? 0, "en")).toBe("1 hr 30 min");

    expect(services.find((service) => service.id === 201)?.durationMinutes).toBe(150);
  });

  it("excludes unpublished services by pushing the filter into Odoo", async () => {
    const { client, transport } = createTestClient();
    const services = await new CatalogueRepository(client).listServices();

    expect(services.map((service) => service.id)).not.toContain(105);

    const domain = transport.callsTo(MODELS.product, "search_read")[0]?.args?.[0] as unknown[];
    expect(domain).toContainEqual(["x_softspa_published", "=", true]);
  });

  it("classifies a package by its category", async () => {
    const { client } = createTestClient();
    const services = await new CatalogueRepository(client).listServices();

    expect(services.find((service) => service.id === 201)?.kind).toBe("package");
    expect(services.find((service) => service.id === 101)?.kind).toBe("service");
  });

  it("suppresses Odoo's root 'All' category rather than showing it as a label", async () => {
    const { client } = createTestClient();
    const services = await new CatalogueRepository(client).listServices({
      includeUnpublished: true,
    });

    expect(services.find((service) => service.id === 105)?.category).toBeNull();
  });

  it("falls back to the other language for an untranslated description", async () => {
    // Odoo returns the source term for a missing translation; here the
    // Arabic description is unset entirely.
    const { client } = createTestClient();
    const services = await new CatalogueRepository(client).listServices();

    const massage = services.find((service) => service.id === 102);
    expect(massage?.description.ar).toBe("An unhurried session that begins where tiredness ends.");
    expect(massage?.description.ar).not.toBe("");
  });

  it("includes shared services when filtering to a branch", async () => {
    // A product with no company belongs to every branch in Odoo's
    // multi-company model. Treating it as belonging to none would empty the
    // catalogue.
    const { client } = createTestClient();
    const riyadh = await new CatalogueRepository(client).listServices({ branchId: 2 });

    expect(riyadh.map((service) => service.id)).toContain(101);
    expect(riyadh.map((service) => service.id)).toContain(104);
  });

  it("excludes a branch-specific service from another branch", async () => {
    const { client } = createTestClient();
    const madinah = await new CatalogueRepository(client).listServices({ branchId: 1 });

    // Manicure is Riyadh-only.
    expect(madinah.map((service) => service.id)).not.toContain(104);
  });

  it("scopes the read to the branch company so pricelists apply", async () => {
    const { client, transport } = createTestClient();
    await new CatalogueRepository(client).listServices({ branchId: 2 });

    const context = transport.callsTo(MODELS.product, "search_read")[0]?.context;
    expect(context).toMatchObject({ allowed_company_ids: [2], company_id: 2 });
  });
});

describe("CatalogueRepository.priceFor", () => {
  it("resolves the price through the pricelist, not list_price", async () => {
    // Reading list_price would silently ignore every branch pricelist, and
    // the wrong number would be quoted with total confidence.
    const { client, transport } = createTestClient();
    const price = await new CatalogueRepository(client).priceFor(101, 2);

    // Riyadh carries a 10% premium in the fixtures.
    expect(halalasToSar(price.priceHalalas)).toBeCloseTo(385, 2);

    const context = transport.callsTo(MODELS.product, "read")[0]?.context;
    expect(context).toMatchObject({ pricelist: 3, quantity: 1, company_id: 2 });
  });

  it("returns the base price for a branch with no premium", async () => {
    const { client } = createTestClient();
    const price = await new CatalogueRepository(client).priceFor(101, 1);
    expect(price.priceHalalas).toBe(35_000);
  });

  it("returns SAR in halalas as an integer", async () => {
    const { client } = createTestClient();
    const price = await new CatalogueRepository(client).priceFor(102, 2);

    expect(price.currency).toBe("SAR");
    expect(Number.isInteger(price.priceHalalas)).toBe(true);
    // 420 * 1.1 = 462.00000000000006 in IEEE-754.
    expect(price.priceHalalas).toBe(46_200);
  });

  it("raises NOT_FOUND for a service the branch does not offer", async () => {
    const { client } = createTestClient();
    await expect(new CatalogueRepository(client).priceFor(999_999, 1)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});
