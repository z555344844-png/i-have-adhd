import { isLocale } from "@softspa/core";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { buildPageMetadata } from "@/lib/seo/metadata";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = await getTranslations({ locale, namespace: "book.confirmed.meta" });

  return buildPageMetadata({
    locale,
    path: "/book/confirmed",
    title: t("title"),
    description: t("description"),
    noIndex: true,
  });
}

/**
 * The confirmation page.
 *
 * Shows the reference and nothing else about the customer. The full booking
 * detail goes to them over WhatsApp (module 6) and lives in their account
 * (module 5) — a URL that renders someone's name and appointment from a
 * guessable reference is a URL that can be shared or scraped.
 */
export default async function BookingConfirmedPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ reference?: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);

  const { reference } = await searchParams;
  const t = await getTranslations("book.confirmed");

  return (
    <div className="mx-auto max-w-2xl px-4 py-24 text-center sm:px-6">
      <h1 className="text-3xl font-semibold text-primary">{t("heading")}</h1>
      <p className="mt-4 text-muted">{t("body")}</p>

      {reference && (
        <div className="mt-10 inline-block rounded-lg border border-border bg-surface px-8 py-5">
          <span className="block text-xs text-muted">{t("reference")}</span>
          <span dir="ltr" className="tabular mt-1 block text-lg font-semibold text-ink">
            {/* Rendered as text, never as HTML — it arrives in a query string. */}
            {reference.slice(0, 40)}
          </span>
        </div>
      )}

      <div className="mt-12">
        <Link
          href="/"
          className="rounded-md bg-primary px-6 py-3 text-sm font-medium text-primary-contrast transition-colors hover:bg-primary-hover"
        >
          {t("backHome")}
        </Link>
      </div>
    </div>
  );
}
