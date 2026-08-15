"use client";

import { type Locale, otherLocale } from "@softspa/core";
import { useTranslations } from "next-intl";
import { useParams } from "next/navigation";
import { usePathname, useRouter } from "@/i18n/navigation";

/**
 * Switches locale while staying on the same page.
 *
 * The naive implementation — linking to `/en` — throws the visitor back to
 * the home page from wherever they were, which is the single most common
 * bilingual-site annoyance. `usePathname` from our navigation helpers returns
 * the path *without* the locale prefix, so the same route is preserved.
 */
export function LocaleSwitcher({ locale }: { locale: Locale }) {
  const t = useTranslations("locale");
  const router = useRouter();
  const pathname = usePathname();
  const params = useParams();

  const target = otherLocale(locale);

  return (
    <button
      type="button"
      onClick={() => {
        router.replace(
          // @ts-expect-error — pathname is a known route; params carries any
          // dynamic segments the current route defines.
          { pathname, params },
          { locale: target },
        );
      }}
      aria-label={t("switchLabel")}
      lang={target === "ar" ? "ar" : "en"}
      className="rounded-md border border-border px-3 py-1.5 text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
    >
      {t("switchTo")}
    </button>
  );
}
