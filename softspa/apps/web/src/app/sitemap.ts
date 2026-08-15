import { LOCALES, localeTag } from "@softspa/core";
import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/seo/metadata";

/**
 * The sitemap is generated, not maintained by hand.
 *
 * Service and branch URLs will be appended from Odoo in module 2 — the whole
 * point of Odoo owning the catalogue is that publishing a new service puts it
 * in the sitemap with no deploy.
 *
 * Each entry carries its `alternates.languages` cluster so Google sees the
 * two locales as one page in two languages rather than duplicate content.
 */
const staticPaths: {
  path: string;
  priority: number;
  changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"];
}[] = [
  { path: "", priority: 1, changeFrequency: "weekly" },
  { path: "/services", priority: 0.9, changeFrequency: "daily" },
  { path: "/branches", priority: 0.8, changeFrequency: "monthly" },
  { path: "/offers", priority: 0.7, changeFrequency: "weekly" },
];

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();

  return staticPaths.flatMap(({ path, priority, changeFrequency }) => {
    const languages: Record<string, string> = {};
    for (const locale of LOCALES) {
      languages[localeTag[locale]] = absoluteUrl(`/${locale}${path}`);
    }

    return LOCALES.map((locale) => ({
      url: absoluteUrl(`/${locale}${path}`),
      lastModified,
      changeFrequency,
      priority,
      alternates: { languages },
    }));
  });
}
