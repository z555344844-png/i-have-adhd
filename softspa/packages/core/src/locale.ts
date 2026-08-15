import { z } from "zod";

/**
 * Arabic is the default. English is the switch, not the other way round —
 * this ordering is load-bearing for the default-locale redirect and for the
 * fallback in `pickLocale`.
 */
export const LOCALES = ["ar", "en"] as const;
export const DEFAULT_LOCALE = "ar" as const;

export const localeSchema = z.enum(LOCALES);
export type Locale = z.infer<typeof localeSchema>;

export type Direction = "rtl" | "ltr";

export const localeDirection: Record<Locale, Direction> = {
  ar: "rtl",
  en: "ltr",
};

/** BCP-47 tags. `-SA` matters: it selects Arabic-Indic digits and SAR. */
export const localeTag: Record<Locale, string> = {
  ar: "ar-SA",
  en: "en-SA",
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

export function otherLocale(locale: Locale): Locale {
  return locale === "ar" ? "en" : "ar";
}
