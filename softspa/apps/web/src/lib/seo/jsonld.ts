import { type Branch, type Locale, type Service, halalasToSar, pickLocale } from "@softspa/core";
import { absoluteUrl, siteUrl } from "./metadata";

/**
 * Structured data. `DaySpa` is the correct schema.org type for a spa — using
 * the generic `LocalBusiness` loses the category signal that puts a branch in
 * the right local pack.
 *
 * Everything here is projected from Odoo records. Nothing is invented: if a
 * branch has no coordinates in Odoo, the geo block is omitted rather than
 * guessed, because a wrong pin on a map is worse than no pin.
 */

export interface JsonLd {
  "@context": "https://schema.org";
  [key: string]: unknown;
}

export function organizationJsonLd(locale: Locale): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: locale === "ar" ? "سوفت سبا" : "Soft Spa",
    alternateName: locale === "ar" ? "Soft Spa" : "سوفت سبا",
    url: siteUrl(),
    logo: absoluteUrl("/brand/logo.png"),
    slogan: locale === "ar" ? "هدوء حقيقي" : "Genuine Calm",
    areaServed: { "@type": "Country", name: "SA" },
  };
}

export function branchJsonLd(branch: Branch, locale: Locale): JsonLd {
  const node: JsonLd = {
    "@context": "https://schema.org",
    "@type": "DaySpa",
    "@id": absoluteUrl(`/${locale}/branches#${branch.slug}`),
    name: pickLocale(branch.name, locale),
    url: absoluteUrl(`/${locale}/branches`),
    telephone: branch.phone,
    address: {
      "@type": "PostalAddress",
      streetAddress: pickLocale(branch.address, locale),
      addressLocality: pickLocale(branch.city, locale),
      addressCountry: "SA",
    },
    currenciesAccepted: "SAR",
    priceRange: "$$",
  };

  if (branch.latitude !== null && branch.longitude !== null) {
    node.geo = {
      "@type": "GeoCoordinates",
      latitude: branch.latitude,
      longitude: branch.longitude,
    };
  }

  return node;
}

export function serviceJsonLd(service: Service, locale: Locale): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    "@id": absoluteUrl(`/${locale}/services#${service.slug}`),
    name: pickLocale(service.name, locale),
    description: pickLocale(service.description, locale),
    serviceType: service.category ? pickLocale(service.category, locale) : undefined,
    provider: {
      "@type": "DaySpa",
      name: locale === "ar" ? "سوفت سبا" : "Soft Spa",
      url: siteUrl(),
    },
    offers: {
      "@type": "Offer",
      // schema.org wants a decimal price string. This is the only place in the
      // codebase that renders halalas as a decimal, and it is for crawlers,
      // never for a charge.
      price: halalasToSar(service.priceHalalas).toFixed(2),
      priceCurrency: "SAR",
      availability: "https://schema.org/InStock",
      url: absoluteUrl(`/${locale}/services`),
    },
  };
}

export interface BreadcrumbEntry {
  name: string;
  /** Path including the locale prefix. */
  path: string;
}

export function breadcrumbJsonLd(entries: BreadcrumbEntry[]): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: entries.map((entry, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: entry.name,
      item: absoluteUrl(entry.path),
    })),
  };
}

/**
 * Serialise for a <script type="application/ld+json">. The `<` escape stops a
 * name containing `</script>` from breaking out of the tag — service names
 * come from Odoo, which staff edit, so this is untrusted input.
 */
export function serializeJsonLd(data: JsonLd | JsonLd[]): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
