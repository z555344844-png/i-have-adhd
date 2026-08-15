import { AppError, type Service, sarToHalalas } from "@softspa/core";
import type { OdooClient } from "../client";
import { appointmentDurationMinutes, toService } from "../mappers";
import {
  CUSTOM_FIELDS,
  MODELS,
  type RawAppointmentType,
  type RawProduct,
  many2oneId,
  rawAppointmentTypeSchema,
  rawProductSchema,
} from "../schema";

const PRODUCT_FIELDS = [
  "id",
  "name",
  "description_sale",
  "list_price",
  "categ_id",
  "company_id",
  "type",
  CUSTOM_FIELDS.servicePublished,
  CUSTOM_FIELDS.serviceSlug,
  CUSTOM_FIELDS.serviceAppointmentType,
];

export interface ListServicesOptions {
  /** Restrict to services offered by one branch. */
  branchId?: number;
  /** Include unpublished records. Admin previews only. */
  includeUnpublished?: boolean;
}

/**
 * Services and packages are `product.product` records of type `service`.
 *
 * The price returned here is the **browsing** price: what the customer sees
 * on a card. It is explicitly not the price anything is charged at. The
 * booking flow re-reads the price from Odoo immediately before payment, so a
 * price edited while someone was browsing cannot be locked in by a stale
 * page.
 */
export class CatalogueRepository {
  constructor(private readonly client: OdooClient) {}

  async listServices(options: ListServicesOptions = {}): Promise<Service[]> {
    const domain: unknown[] = [["type", "=", "service"]];

    if (!options.includeUnpublished) {
      domain.push([CUSTOM_FIELDS.servicePublished, "=", true]);
    }

    if (options.branchId !== undefined) {
      // A product with no company is shared across every branch — that is
      // Odoo's multi-company convention, and treating it as "belongs to
      // nobody" would hide the shared catalogue entirely.
      domain.push("|", ["company_id", "=", false], ["company_id", "=", options.branchId]);
    }

    const { ar, en } = await this.client.readBilingual<RawProduct & { id: number }>(
      MODELS.product,
      domain,
      PRODUCT_FIELDS,
      {
        order: "categ_id, name",
        // Prices are per-branch through the pricelist attached to the
        // company, so the read has to be scoped to that company.
        context:
          options.branchId !== undefined
            ? { allowed_company_ids: [options.branchId], company_id: options.branchId }
            : {},
      },
    );

    const products = [...ar.values()].map((record) => rawProductSchema.parse(record));
    const durations = await this.loadDurations(products);

    return products.map((product) => {
      const english = en.get(product.id);
      const appointmentTypeId = many2oneId(product[CUSTOM_FIELDS.serviceAppointmentType]);
      const companyId = many2oneId(product.company_id);

      return toService(product, english ? rawProductSchema.parse(english) : undefined, {
        durationMinutes: appointmentTypeId ? (durations.get(appointmentTypeId) ?? 60) : 60,
        // No company means available everywhere; the caller filters against
        // the branch list it already holds.
        branchIds: companyId === null ? [] : [companyId],
        kind: inferKind(product),
      });
    });
  }

  async findById(id: number, branchId?: number): Promise<Service | null> {
    const services = await this.listServices(branchId === undefined ? {} : { branchId });
    return services.find((service) => service.id === id) ?? null;
  }

  /**
   * The pricelist price for a service at a branch — what the customer is
   * quoted before checkout.
   *
   * Odoo's pricelist engine lives behind `_get_product_price`, and the
   * external API refuses to call any method starting with an underscore. The
   * supported route is the computed `price` field, which resolves against
   * `pricelist` and `quantity` in the context. Reading `list_price` instead
   * would silently ignore every branch pricelist.
   *
   * This is still not the number anything is charged from. `confirm_booking`
   * in the addon recomputes the price inside the booking transaction and
   * rejects the request if it moved — see `SOFTSPA_PRICE_CHANGED`.
   */
  async priceFor(
    serviceId: number,
    branchId: number,
    options: { partnerId?: number } = {},
  ): Promise<{ priceHalalas: number; currency: string }> {
    const pricelistId = await this.pricelistForBranch(branchId);

    const rows = await this.client.read<{ id: number; price?: number; list_price: number }>(
      MODELS.product,
      [serviceId],
      ["id", "price", "list_price"],
      {
        context: {
          allowed_company_ids: [branchId],
          company_id: branchId,
          quantity: 1,
          ...(pricelistId !== null ? { pricelist: pricelistId } : {}),
          ...(options.partnerId !== undefined ? { partner: options.partnerId } : {}),
        },
      },
    );

    const row = rows[0];
    if (!row) {
      throw new AppError("NOT_FOUND", {
        detail: `Service ${serviceId} is not available at branch ${branchId}`,
        context: { serviceId, branchId },
      });
    }

    // `price` is absent when no pricelist applies; `list_price` is then the
    // correct answer, not a fallback to zero.
    const sar = typeof row.price === "number" ? row.price : row.list_price;
    return { priceHalalas: sarToHalalas(sar), currency: "SAR" };
  }

  private async pricelistForBranch(branchId: number): Promise<number | null> {
    const rows = await this.client.searchRead<{ id: number }>(
      MODELS.pricelist,
      ["|", ["company_id", "=", branchId], ["company_id", "=", false]],
      ["id"],
      // Company-specific pricelists sort before the shared default, so the
      // branch's own list wins when both exist.
      { order: "company_id desc, sequence, id", limit: 1 },
    );
    return rows[0]?.id ?? null;
  }

  /** Durations live on the appointment type, not the product. */
  private async loadDurations(products: RawProduct[]): Promise<Map<number, number>> {
    const typeIds = [
      ...new Set(
        products
          .map((product) => many2oneId(product[CUSTOM_FIELDS.serviceAppointmentType]))
          .filter((id): id is number => id !== null),
      ),
    ];

    const result = new Map<number, number>();
    if (typeIds.length === 0) return result;

    const rows = await this.client.read<unknown>(MODELS.appointmentType, typeIds, [
      "id",
      "name",
      "appointment_duration",
      "resource_ids",
    ]);

    for (const raw of rows) {
      const type: RawAppointmentType = rawAppointmentTypeSchema.parse(raw);
      result.set(type.id, appointmentDurationMinutes(type));
    }

    return result;
  }
}

/**
 * Packages are products whose category is marked as such. Odoo has no
 * first-class "bundle" flag on a service product, so the category name is the
 * convention — documented in docs/odoo-setup.md.
 */
function inferKind(product: RawProduct): Service["kind"] {
  const category = Array.isArray(product.categ_id) ? product.categ_id[1] : "";
  return /باقة|باقات|package|bundle/i.test(category) ? "package" : "service";
}
