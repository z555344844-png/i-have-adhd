"use client";

import { useTranslations } from "next-intl";
import { useEffect } from "react";

/**
 * The last line of defence. Pages are expected to degrade gracefully on their
 * own — an Odoo outage renders a calm "try again shortly", not this — so
 * reaching here means something genuinely unexpected happened and it should
 * be reported, not just shown.
 */
export default function LocaleError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations("error.generic");

  useEffect(() => {
    // Sentry is wired in module 9. The digest is the only safe identifier to
    // surface — the message may contain internal detail.
    console.error("Unhandled render error", { digest: error.digest });
  }, [error]);

  return (
    <div className="mx-auto max-w-2xl px-4 py-32 text-center sm:px-6">
      <h1 className="text-2xl font-semibold text-primary">{t("title")}</h1>
      <p className="mt-4 text-muted">{t("body")}</p>
      <button
        type="button"
        onClick={reset}
        className="mt-10 rounded-md bg-primary px-6 py-3 text-sm font-medium text-primary-contrast transition-colors hover:bg-primary-hover"
      >
        {t("cta")}
      </button>
    </div>
  );
}
