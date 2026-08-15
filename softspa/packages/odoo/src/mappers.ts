import {
  type Branch,
  type LocalizedText,
  type Service,
  type Slot,
  odooDatetimeToIso,
  sarToHalalas,
  slugify,
} from "@softspa/core";
import {
  CUSTOM_FIELDS,
  type RawAppointmentType,
  type RawCompany,
  type RawProduct,
  type RawSlot,
  many2oneId,
  many2oneName,
} from "./schema";

/**
 * Projection from Odoo records into the domain.
 *
 * Two rules run through all of it:
 *
 *   1. **Never invent.** A missing coordinate stays null; it does not become
 *      a city centre. A missing translation falls back to the other language,
 *      which is visible and fixable, rather than to an empty string.
 *   2. **Never trust the shape.** `false` where a string was expected is
 *      normal Odoo behaviour, not a corrupt database, and the zod schemas in
 *      `schema.ts` absorb it before it reaches here.
 */

function localized(ar: string | undefined, en: string | undefined): LocalizedText {
  const arabic = (ar ?? "").trim();
  const english = (en ?? "").trim();
  // An untranslated record shows the source term in both reads. Falling back
  // keeps the page readable instead of blank.
  return { ar: arabic || english, en: english || arabic };
}

export interface BranchGeo {
  latitude: number | null;
  longitude: number | null;
}

export function toBranch(
  ar: RawCompany,
  en: RawCompany | undefined,
  geo: BranchGeo = { latitude: null, longitude: null },
): Branch {
  const name = localized(ar.name, en?.name);
  const configuredSlug = ar[CUSTOM_FIELDS.branchSlug];

  return {
    id: ar.id,
    // A configured slug is stable across renames; the derived one is a
    // fallback so a newly created branch is still reachable before an
    // administrator fills the field in.
    slug: configuredSlug ?? slugify(en?.name ?? ar.name) ?? String(ar.id),
    name,
    city: localized(ar.city, en?.city),
    address: localized(ar.street, en?.street),
    phone: ar.phone,
    latitude: geo.latitude,
    longitude: geo.longitude,
    timezone: "Asia/Riyadh",
    published: ar[CUSTOM_FIELDS.branchPublished] === true,
  };
}

export interface ProductPricing {
  /** Pricelist price for this branch, in SAR. Falls back to `list_price`. */
  priceSar: number;
}

export function toService(
  ar: RawProduct,
  en: RawProduct | undefined,
  options: {
    pricing?: ProductPricing;
    durationMinutes: number;
    branchIds: number[];
    kind?: Service["kind"];
  },
): Service {
  const categoryId = many2oneId(ar.categ_id);
  const arCategory = many2oneName(ar.categ_id);
  const enCategory = many2oneName(en?.categ_id);

  // Odoo always has a root "All" category. Surfacing it as a real category
  // would put a meaningless label on every card.
  const hasRealCategory =
    categoryId !== null && arCategory !== null && !/^all\b/i.test(arCategory.trim());

  const configuredSlug = ar[CUSTOM_FIELDS.serviceSlug];
  const priceSar = options.pricing?.priceSar ?? ar.list_price;

  return {
    id: ar.id,
    kind: options.kind ?? "service",
    slug: configuredSlug ?? slugify(en?.name ?? ar.name) ?? String(ar.id),
    name: localized(ar.name, en?.name),
    description: localized(ar.description_sale, en?.description_sale),
    categoryId: hasRealCategory ? categoryId : null,
    category: hasRealCategory ? localized(arCategory, enCategory ?? arCategory) : null,
    // The float that arrives here is a JSON number from Odoo. Converting at
    // the boundary means no float reaches the rest of the system.
    priceHalalas: sarToHalalas(priceSar),
    durationMinutes: options.durationMinutes,
    imageUrl: null,
    branchIds: options.branchIds,
    appointmentTypeId: many2oneId(ar[CUSTOM_FIELDS.serviceAppointmentType]),
    published: ar[CUSTOM_FIELDS.servicePublished] === true,
  };
}

/**
 * Odoo stores `appointment_duration` as a float number of HOURS. 1.5 means
 * ninety minutes. Reading it as minutes gives a ninety-minute massage a
 * one-and-a-half-minute slot, and the booking grid looks plausible either way.
 */
export function appointmentDurationMinutes(type: Pick<RawAppointmentType, "appointment_duration">) {
  const minutes = Math.round(type.appointment_duration * 60);
  return minutes > 0 ? minutes : 60;
}

export function toSlot(raw: RawSlot): Slot {
  return {
    startsAt: odooDatetimeToIso(raw.start),
    endsAt: odooDatetimeToIso(raw.end),
    resourceIds: raw.resource_ids,
    capacityRemaining: raw.remaining,
  };
}
