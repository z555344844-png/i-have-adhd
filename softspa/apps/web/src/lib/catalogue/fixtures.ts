import type { Branch, Service } from "@softspa/core";
import { sarToHalalas, slugify } from "@softspa/core";
import type { CatalogueSource } from "./source";

/**
 * Development and test fixtures.
 *
 * These exist so the website can be built and tested before the Odoo
 * integration lands in module 2. They are shaped like real Odoo projections —
 * same ids, same nullable fields — so the UI meets the real data's edge cases
 * (a branch with no coordinates, a package with no category) rather than an
 * idealised version of it.
 *
 * The prices here are ILLUSTRATIVE and deliberately not Soft Spa's real
 * prices. The constructor refuses to run in production.
 */

const branches: Branch[] = [
  {
    id: 1,
    slug: "al-madinah",
    name: { ar: "سوفت سبا — المدينة المنورة", en: "Soft Spa — Al-Madinah" },
    city: { ar: "المدينة المنورة", en: "Al-Madinah" },
    address: { ar: "حي الأزهري، المدينة المنورة", en: "Al-Azhari District, Al-Madinah" },
    phone: "+966148000000",
    latitude: 24.4686,
    longitude: 39.6142,
    timezone: "Asia/Riyadh",
    published: true,
  },
  {
    id: 2,
    slug: "riyadh-plus",
    name: { ar: "سوفت سبا بلس — الرياض", en: "Soft Spa Plus — Riyadh" },
    city: { ar: "الرياض", en: "Riyadh" },
    address: { ar: "حي الملقا، الرياض", en: "Al-Malqa District, Riyadh" },
    phone: "+966118000000",
    latitude: 24.7743,
    longitude: 46.6386,
    timezone: "Asia/Riyadh",
    published: true,
  },
  {
    // A branch Odoo knows about but has not published yet — the "launching
    // soon" case the brief calls out. The UI must not link it for booking.
    id: 3,
    slug: "riyadh-north",
    name: { ar: "سوفت سبا — شمال الرياض", en: "Soft Spa — North Riyadh" },
    city: { ar: "الرياض", en: "Riyadh" },
    address: { ar: "شمال الرياض", en: "North Riyadh" },
    phone: "+966118000001",
    // No coordinates yet: exercises the "omit geo from JSON-LD" path.
    latitude: null,
    longitude: null,
    timezone: "Asia/Riyadh",
    published: false,
  },
];

interface ServiceSeed {
  id: number;
  kind: Service["kind"];
  ar: string;
  en: string;
  descAr: string;
  descEn: string;
  category: { ar: string; en: string } | null;
  sar: number;
  minutes: number;
  branchIds: number[];
}

const seeds: ServiceSeed[] = [
  {
    id: 101,
    kind: "service",
    ar: "حمّام مغربي",
    en: "Moroccan Bath",
    descAr: "تقشير وتنعيم يعيد لبشرتك صفاءها.",
    descEn: "Exfoliation and softening that restores your skin's clarity.",
    category: { ar: "العناية بالجسم", en: "Body care" },
    sar: 350,
    minutes: 60,
    branchIds: [1, 2],
  },
  {
    id: 102,
    kind: "service",
    ar: "مساج استرخائي",
    en: "Relaxation Massage",
    descAr: "جلسة هادئة تبدأ من حيث ينتهي التعب.",
    descEn: "An unhurried session that begins where tiredness ends.",
    category: { ar: "المساج", en: "Massage" },
    sar: 420,
    minutes: 90,
    branchIds: [1, 2],
  },
  {
    id: 103,
    kind: "service",
    ar: "عناية بالوجه",
    en: "Facial Care",
    descAr: "تنظيف عميق وترطيب يمنح وجهك انتعاشه.",
    descEn: "Deep cleansing and hydration that leaves your face refreshed.",
    category: { ar: "العناية بالبشرة", en: "Skincare" },
    sar: 300,
    minutes: 45,
    branchIds: [1, 2],
  },
  {
    id: 104,
    kind: "service",
    ar: "مانيكير وبديكير",
    en: "Manicure & Pedicure",
    descAr: "عناية كاملة باليدين والقدمين.",
    descEn: "Complete care for hands and feet.",
    category: { ar: "العناية بالأظافر", en: "Nail care" },
    sar: 220,
    minutes: 60,
    branchIds: [2],
  },
  {
    id: 201,
    kind: "package",
    ar: "باقة الهدوء",
    en: "The Calm Package",
    descAr: "حمّام مغربي ومساج استرخائي في زيارة واحدة.",
    descEn: "A Moroccan bath and a relaxation massage in one visit.",
    // A package with no category — Odoo allows it, so the UI must handle it.
    category: null,
    sar: 690,
    minutes: 150,
    branchIds: [1, 2],
  },
];

function toService(seed: ServiceSeed): Service {
  return {
    id: seed.id,
    kind: seed.kind,
    slug: slugify(seed.ar),
    name: { ar: seed.ar, en: seed.en },
    description: { ar: seed.descAr, en: seed.descEn },
    categoryId: seed.category ? seed.id % 10 : null,
    category: seed.category,
    priceHalalas: sarToHalalas(seed.sar),
    durationMinutes: seed.minutes,
    imageUrl: null,
    branchIds: seed.branchIds,
    appointmentTypeId: seed.id,
    published: true,
  };
}

export class FixtureCatalogueSource implements CatalogueSource {
  constructor() {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "FixtureCatalogueSource must never run in production. " +
          "Prices and services come from Odoo — see packages/odoo (module 2).",
      );
    }
  }

  async listBranches(): Promise<Branch[]> {
    return branches.filter((branch) => branch.published);
  }

  /** Includes unpublished branches — the branches page shows "opening soon". */
  async listAllBranches(): Promise<Branch[]> {
    return [...branches];
  }

  async listServices(options: { branchId?: number } = {}): Promise<Service[]> {
    const all = seeds.map(toService).filter((service) => service.published);
    if (options.branchId === undefined) return all;
    return all.filter((service) => service.branchIds.includes(options.branchId as number));
  }

  async getBranchBySlug(slug: string): Promise<Branch | null> {
    return branches.find((branch) => branch.slug === slug) ?? null;
  }

  async getServiceById(id: number): Promise<Service | null> {
    const found = seeds.find((seed) => seed.id === id);
    return found ? toService(found) : null;
  }
}
