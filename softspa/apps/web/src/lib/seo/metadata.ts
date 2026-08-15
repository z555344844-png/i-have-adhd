import { LOCALES, type Locale, localeTag } from "@softspa/core";
import type { Metadata } from "next";

/**
 * The canonical public origin. Absolute URLs are required for canonical tags,
 * hreflang, OG images and JSON-LD — a relative URL in any of those is
 * silently ignored by crawlers.
 */
export function siteUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL ?? process.env.PUBLIC_SITE_URL;
  return (configured ?? "http://localhost:3000").replace(/\/$/, "");
}

export function absoluteUrl(path: string): string {
  return `${siteUrl()}${path.startsWith("/") ? path : `/${path}`}`;
}

export interface PageSeoOptions {
  locale: Locale;
  /** Path WITHOUT the locale prefix, e.g. `/services` or `/` for home. */
  path: string;
  title: string;
  description: string;
  /** Omit to fall back to the branded default OG image. */
  ogImagePath?: string;
  /** Pages that should not be indexed — checkout steps, account pages. */
  noIndex?: boolean;
}

/**
 * Every page's metadata goes through here so the hreflang cluster and the
 * canonical URL can never disagree. Hand-writing `alternates` per page is how
 * one locale ends up pointing at the wrong sibling.
 */
export function buildPageMetadata({
  locale,
  path,
  title,
  description,
  ogImagePath,
  noIndex = false,
}: PageSeoOptions): Metadata {
  const normalized = path === "/" ? "" : path.replace(/\/$/, "");
  const canonical = absoluteUrl(`/${locale}${normalized}`);

  const languages: Record<string, string> = {};
  for (const alt of LOCALES) {
    languages[localeTag[alt]] = absoluteUrl(`/${alt}${normalized}`);
  }
  // x-default points at Arabic: the primary audience is Saudi, and sending an
  // unknown-locale crawler to English would misrepresent the site.
  languages["x-default"] = absoluteUrl(`/ar${normalized}`);

  return {
    title,
    description,
    alternates: { canonical, languages },
    openGraph: {
      type: "website",
      siteName: locale === "ar" ? "سوفت سبا" : "Soft Spa",
      locale: localeTag[locale],
      alternateLocale: LOCALES.filter((l) => l !== locale).map((l) => localeTag[l]),
      url: canonical,
      title,
      description,
      images: [
        {
          url: absoluteUrl(ogImagePath ?? `/og/${locale}/default.png`),
          width: 1200,
          height: 630,
          alt: title,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
    robots: noIndex
      ? { index: false, follow: false, nocache: true }
      : {
          index: true,
          follow: true,
          googleBot: { index: true, follow: true, "max-image-preview": "large" },
        },
  };
}
