import type { Branch } from "@softspa/core";
import type { OdooClient } from "../client";
import { toBranch } from "../mappers";
import {
  CUSTOM_FIELDS,
  MODELS,
  type RawCompany,
  many2oneId,
  rawCompanySchema,
  rawPartnerGeoSchema,
} from "../schema";

const COMPANY_FIELDS = [
  "id",
  "name",
  "street",
  "city",
  "phone",
  "partner_id",
  CUSTOM_FIELDS.branchPublished,
  CUSTOM_FIELDS.branchSlug,
];

/**
 * Branches are `res.company` records.
 *
 * There is no branch list anywhere in this codebase. Opening a fourth branch
 * means creating the company in Odoo and ticking "published" — this
 * repository picks it up on the next read with no deploy, which is the whole
 * point of the arrangement.
 */
export class BranchRepository {
  constructor(private readonly client: OdooClient) {}

  /** Branches the website may show. `publishedOnly: false` includes "opening soon". */
  async list(options: { publishedOnly?: boolean } = {}): Promise<Branch[]> {
    const publishedOnly = options.publishedOnly ?? true;
    const domain = publishedOnly ? [[CUSTOM_FIELDS.branchPublished, "=", true]] : [];

    const { ar, en } = await this.client.readBilingual<RawCompany & { id: number }>(
      MODELS.company,
      domain,
      COMPANY_FIELDS,
      { order: "sequence, name" },
    );

    const parsedAr = [...ar.values()].map((record) => rawCompanySchema.parse(record));
    const geo = await this.loadGeo(parsedAr);

    return parsedAr.map((record) => {
      const english = en.get(record.id);
      return toBranch(
        record,
        english ? rawCompanySchema.parse(english) : undefined,
        geo.get(record.id) ?? { latitude: null, longitude: null },
      );
    });
  }

  async findBySlug(slug: string): Promise<Branch | null> {
    const branches = await this.list({ publishedOnly: false });
    return branches.find((branch) => branch.slug === slug) ?? null;
  }

  async findById(id: number): Promise<Branch | null> {
    const branches = await this.list({ publishedOnly: false });
    return branches.find((branch) => branch.id === id) ?? null;
  }

  /**
   * Coordinates live on the company's partner, not the company. One extra
   * read for all branches rather than one per branch — there are only ever a
   * handful, but an N+1 here would be an N+1 against an ERP.
   */
  private async loadGeo(
    companies: RawCompany[],
  ): Promise<Map<number, { latitude: number | null; longitude: number | null }>> {
    const partnerToCompany = new Map<number, number>();
    for (const company of companies) {
      const partnerId = many2oneId(company.partner_id);
      if (partnerId !== null) partnerToCompany.set(partnerId, company.id);
    }

    const result = new Map<number, { latitude: number | null; longitude: number | null }>();
    if (partnerToCompany.size === 0) return result;

    const partners = await this.client.read<unknown>(
      MODELS.partner,
      [...partnerToCompany.keys()],
      ["id", "partner_latitude", "partner_longitude"],
    );

    for (const raw of partners) {
      const partner = rawPartnerGeoSchema.parse(raw);
      const companyId = partnerToCompany.get(partner.id);
      if (companyId === undefined) continue;

      // Odoo initialises these to 0.0 rather than null, and 0,0 is in the
      // Atlantic. Treat the origin as "not set" — a pin off the coast of
      // Ghana is worse than no pin at all.
      const latitude = partner.partner_latitude || null;
      const longitude = partner.partner_longitude || null;
      result.set(companyId, {
        latitude: latitude === 0 ? null : latitude,
        longitude: longitude === 0 ? null : longitude,
      });
    }

    return result;
  }
}
