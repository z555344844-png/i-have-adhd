import type { MetadataRoute } from "next";
import { absoluteUrl, siteUrl } from "@/lib/seo/metadata";

export default function robots(): MetadataRoute.Robots {
  // Any non-production deployment must not be indexed. A staging site that
  // ranks for the brand's own name is a marketing problem that takes months
  // to undo.
  const isProduction =
    process.env.NODE_ENV === "production" && !/staging|preview|vercel\.app/.test(siteUrl());

  if (!isProduction) {
    return { rules: [{ userAgent: "*", disallow: "/" }] };
  }

  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          // Checkout, account and API surfaces carry no ranking value and
          // may expose booking references in URLs.
          "/ar/account",
          "/en/account",
          "/ar/book/confirm",
          "/en/book/confirm",
          "/api/",
        ],
      },
    ],
    sitemap: absoluteUrl("/sitemap.xml"),
    host: siteUrl(),
  };
}
