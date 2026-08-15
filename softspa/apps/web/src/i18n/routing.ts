import { LOCALES, DEFAULT_LOCALE } from "@softspa/core";
import { defineRouting } from "next-intl/routing";

/**
 * Arabic is the default locale and it is *always* in the URL — `localePrefix:
 * "always"` rather than hiding `/ar`.
 *
 * Hiding the default prefix means the same content is reachable at `/` and
 * `/ar/...`, which splits ranking signals and makes hreflang ambiguous. One
 * canonical URL per locale is worth the extra three characters.
 */
export const routing = defineRouting({
  locales: LOCALES,
  defaultLocale: DEFAULT_LOCALE,
  localePrefix: "always",
  localeDetection: true,
});
