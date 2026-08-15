import type { Branch, Service } from "@softspa/core";
import { sarToHalalas } from "@softspa/core";
import { beforeEach, describe, expect, it } from "vitest";
import { branchJsonLd, breadcrumbJsonLd, serializeJsonLd, serviceJsonLd } from "./jsonld";
import { absoluteUrl, buildPageMetadata } from "./metadata";

// Set before any describe body runs — `siteUrl()` reads the environment at
// call time, and some cases below build metadata during collection.
process.env.NEXT_PUBLIC_SITE_URL = "https://softspa.sa";

beforeEach(() => {
  process.env.NEXT_PUBLIC_SITE_URL = "https://softspa.sa";
});

describe("buildPageMetadata", () => {
  const metadata = buildPageMetadata({
    locale: "ar",
    path: "/services",
    title: "الخدمات",
    description: "وصف",
  });

  it("sets an absolute canonical for this locale", () => {
    expect(metadata.alternates?.canonical).toBe("https://softspa.sa/ar/services");
  });

  it("declares both locales plus x-default", () => {
    expect(metadata.alternates?.languages).toEqual({
      "ar-SA": "https://softspa.sa/ar/services",
      "en-SA": "https://softspa.sa/en/services",
      "x-default": "https://softspa.sa/ar/services",
    });
  });

  it("points x-default at Arabic, the primary audience", () => {
    const en = buildPageMetadata({ locale: "en", path: "/services", title: "t", description: "d" });
    expect(en.alternates?.languages?.["x-default"]).toBe("https://softspa.sa/ar/services");
  });

  it("produces a clean canonical for the home page rather than a trailing slash", () => {
    const home = buildPageMetadata({ locale: "ar", path: "/", title: "t", description: "d" });
    expect(home.alternates?.canonical).toBe("https://softspa.sa/ar");
  });

  it("marks private pages noindex", () => {
    const account = buildPageMetadata({
      locale: "ar",
      path: "/account",
      title: "t",
      description: "d",
      noIndex: true,
    });
    expect(account.robots).toMatchObject({ index: false, follow: false });
  });
});

describe("absoluteUrl", () => {
  it("never produces a double slash", () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://softspa.sa/";
    expect(absoluteUrl("/ar")).toBe("https://softspa.sa/ar");
    expect(absoluteUrl("ar")).toBe("https://softspa.sa/ar");
  });
});

const branch: Branch = {
  id: 1,
  slug: "al-madinah",
  name: { ar: "سوفت سبا — المدينة المنورة", en: "Soft Spa — Al-Madinah" },
  city: { ar: "المدينة المنورة", en: "Al-Madinah" },
  address: { ar: "حي الأزهري", en: "Al-Azhari District" },
  phone: "+966148000000",
  latitude: 24.4686,
  longitude: 39.6142,
  timezone: "Asia/Riyadh",
  published: true,
};

describe("branchJsonLd", () => {
  it("uses DaySpa, not the generic LocalBusiness", () => {
    expect(branchJsonLd(branch, "ar")["@type"]).toBe("DaySpa");
  });

  it("localises the name and address", () => {
    expect(branchJsonLd(branch, "en").name).toBe("Soft Spa — Al-Madinah");
    expect(branchJsonLd(branch, "ar").name).toBe("سوفت سبا — المدينة المنورة");
  });

  it("omits geo rather than guessing when Odoo has no coordinates", () => {
    // A wrong pin on a map is worse than no pin.
    const withoutGeo = branchJsonLd({ ...branch, latitude: null, longitude: null }, "ar");
    expect(withoutGeo.geo).toBeUndefined();
  });
});

const service: Service = {
  id: 101,
  kind: "service",
  slug: "حمام-مغربي",
  name: { ar: "حمّام مغربي", en: "Moroccan Bath" },
  description: { ar: "وصف", en: "Description" },
  categoryId: 1,
  category: { ar: "العناية بالجسم", en: "Body care" },
  priceHalalas: sarToHalalas(350),
  durationMinutes: 60,
  imageUrl: null,
  branchIds: [1],
  appointmentTypeId: 5,
  published: true,
};

describe("serviceJsonLd", () => {
  it("renders the price as a decimal string in SAR", () => {
    expect(serviceJsonLd(service, "ar").offers).toMatchObject({
      price: "350.00",
      priceCurrency: "SAR",
    });
  });

  it("does not lose halalas on an awkward price", () => {
    const odd = { ...service, priceHalalas: sarToHalalas(349.99) };
    expect((serviceJsonLd(odd, "en").offers as { price: string }).price).toBe("349.99");
  });
});

describe("breadcrumbJsonLd", () => {
  it("numbers positions from one and absolutises paths", () => {
    const crumbs = breadcrumbJsonLd([
      { name: "الرئيسية", path: "/ar" },
      { name: "الخدمات", path: "/ar/services" },
    ]);
    expect(crumbs.itemListElement).toEqual([
      {
        "@type": "ListItem",
        position: 1,
        name: "الرئيسية",
        item: "https://softspa.sa/ar",
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "الخدمات",
        item: "https://softspa.sa/ar/services",
      },
    ]);
  });
});

describe("serializeJsonLd", () => {
  it("escapes < so a service name cannot break out of the script tag", () => {
    // Service names are edited by staff in Odoo — untrusted input.
    const malicious = {
      ...service,
      name: { ar: "</script><script>alert(1)</script>", en: "x" },
    };
    const html = serializeJsonLd(serviceJsonLd(malicious, "ar"));
    expect(html).not.toContain("</script>");
    expect(html).toContain("\\u003c");
  });
});
