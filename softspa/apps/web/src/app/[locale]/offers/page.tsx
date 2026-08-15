import { isLocale } from "@softspa/core";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { buildPageMetadata } from "@/lib/seo/metadata";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = await getTranslations({ locale, namespace: "offers.meta" });

  return buildPageMetadata({
    locale,
    path: "/offers",
    title: t("title"),
    description: t("description"),
  });
}

/**
 * Offers are Odoo `loyalty.program` records of type promotion/coupon. Module 2
 * wires them up; until then this renders the honest empty state rather than
 * inventing a discount that no branch would honour at the till.
 */
export default async function OffersPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);

  const t = await getTranslations("offers");

  return (
    <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
      <h1 className="text-3xl font-semibold text-primary sm:text-4xl">{t("heading")}</h1>
      <p className="mt-4 max-w-2xl text-muted">{t("intro")}</p>
      <p className="mt-12 rounded-lg bg-surface-muted p-6 text-muted">{t("empty")}</p>
    </div>
  );
}
