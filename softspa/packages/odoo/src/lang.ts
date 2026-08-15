import type { Locale } from "@softspa/core";

/**
 * Odoo language codes.
 *
 * Odoo ships Arabic as `ar_001` (Arabic — World) and also supports `ar_SA`.
 * Which one a database actually has installed varies, so the code is
 * configurable rather than hardcoded, with `ar_001` as the default because it
 * is what Odoo installs by default.
 *
 * Getting this wrong is quiet: Odoo silently falls back to the source term,
 * so a mismatched code shows English service names on the Arabic site rather
 * than raising anything.
 */
export interface LanguageMap {
  ar: string;
  en: string;
}

export const DEFAULT_LANGUAGES: LanguageMap = {
  ar: "ar_001",
  en: "en_US",
};

export function odooLang(locale: Locale, languages: LanguageMap = DEFAULT_LANGUAGES): string {
  return languages[locale];
}
