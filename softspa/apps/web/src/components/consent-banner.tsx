"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import {
  CONSENT_COOKIE,
  type ConsentState,
  consentCookieAttributes,
  essentialOnly,
  grantAll,
  parseConsent,
  serializeConsent,
} from "@/lib/analytics/consent";
import { Link } from "@/i18n/navigation";

function readCookie(name: string): string | undefined {
  return document.cookie
    .split("; ")
    .find((row) => row.startsWith(`${name}=`))
    ?.slice(name.length + 1);
}

function writeConsent(state: ConsentState): void {
  document.cookie = `${CONSENT_COOKIE}=${serializeConsent(state)}; ${consentCookieAttributes(
    window.location.protocol === "https:",
  )}`;
  // Tag managers subscribe to this rather than polling the cookie.
  window.dispatchEvent(new CustomEvent("softspa:consent", { detail: state }));
}

export function ConsentBanner() {
  const t = useTranslations("consent");
  // Start hidden and reveal after mount. Rendering the banner server-side
  // would show it for a frame to visitors who already decided.
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    setVisible(parseConsent(readCookie(CONSENT_COOKIE)) === null);
  }, []);

  if (!visible) return null;

  function decide(state: ConsentState) {
    writeConsent(state);
    setVisible(false);
  }

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby="consent-heading"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-surface shadow-soft-lg"
    >
      <div className="mx-auto flex max-w-4xl flex-col gap-4 p-5 sm:flex-row sm:items-center">
        <div className="flex-1">
          <h2 id="consent-heading" className="text-sm font-semibold text-ink">
            {t("heading")}
          </h2>
          <p className="mt-1 text-sm text-muted">
            {t("body")}{" "}
            <Link href="/privacy" className="underline underline-offset-2 hover:text-primary">
              {t("privacyLink")}
            </Link>
          </p>
        </div>

        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            onClick={() => decide(essentialOnly())}
            className="rounded-md border border-border px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-surface-muted"
          >
            {t("essentialOnly")}
          </button>
          <button
            type="button"
            onClick={() => decide(grantAll())}
            className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-contrast transition-colors hover:bg-primary-hover"
          >
            {t("acceptAll")}
          </button>
        </div>
      </div>
    </div>
  );
}
