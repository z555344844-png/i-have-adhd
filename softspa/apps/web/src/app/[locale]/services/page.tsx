import { formatDuration, formatMoney, isLocale, pickLocale } from "@softspa/core";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { getCatalogueSource, loadFromCatalogue } from "@/lib/catalogue";
import { breadcrumbJsonLd, serializeJsonLd, serviceJsonLd } from "@/lib/seo/jsonld";
import { buildPageMetadata } from "@/lib/seo/metadata";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = await getTranslations({ locale, namespace: "services.meta" });

  return buildPageMetadata({
    locale,
    path: "/services",
    title: t("title"),
    description: t("description"),
  });
}

export default async function ServicesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);

  const t = await getTranslations("services");
  const nav = await getTranslations("nav");
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  const result = await loadFromCatalogue(getCatalogueSource, (source) => source.listServices());

  return (
    <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
      <h1 className="text-3xl font-semibold text-primary sm:text-4xl">{t("heading")}</h1>
      <p className="mt-4 max-w-2xl text-muted">{t("intro")}</p>

      {result.status === "unavailable" && (
        <p role="status" className="mt-12 rounded-lg bg-surface-muted p-6 text-muted">
          {t("unavailable")}
        </p>
      )}

      {result.status === "empty" && (
        <p className="mt-12 rounded-lg bg-surface-muted p-6 text-muted">{t("empty")}</p>
      )}

      {result.status === "ok" && (
        <>
          <ul className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {result.data.map((service) => (
              <li
                key={service.id}
                id={service.slug}
                className="flex flex-col rounded-lg border border-border bg-surface p-6"
              >
                {service.category && (
                  <p className="text-xs uppercase tracking-wide text-muted">
                    {pickLocale(service.category, locale)}
                  </p>
                )}
                <h2 className="mt-1 text-lg font-semibold text-ink">
                  {pickLocale(service.name, locale)}
                </h2>
                <p className="mt-2 flex-1 text-sm text-muted">
                  {pickLocale(service.description, locale)}
                </p>

                <dl className="mt-6 flex items-baseline justify-between border-t border-border pt-4">
                  <div>
                    <dt className="sr-only">{t("from")}</dt>
                    {/*
                      `tabular` keeps prices aligned in a grid, and `dir="ltr"`
                      keeps the currency on the correct side of the number when
                      the surrounding page is RTL.
                    */}
                    <dd dir="ltr" className="tabular text-lg font-semibold text-primary">
                      {formatMoney(service.priceHalalas, locale)}
                    </dd>
                  </div>
                  <div className="text-end">
                    <dt className="sr-only">{t("duration")}</dt>
                    <dd className="text-sm text-muted">
                      {formatDuration(service.durationMinutes, locale)}
                    </dd>
                  </div>
                </dl>

                <Link
                  href={`/book?service=${service.id}`}
                  className="mt-5 rounded-md bg-primary px-4 py-2 text-center text-sm font-medium text-primary-contrast transition-colors hover:bg-primary-hover"
                >
                  {t("book")}
                </Link>
              </li>
            ))}
          </ul>

          <script
            type="application/ld+json"
            nonce={nonce}
            dangerouslySetInnerHTML={{
              __html: serializeJsonLd([
                breadcrumbJsonLd([
                  { name: nav("home"), path: `/${locale}` },
                  { name: nav("services"), path: `/${locale}/services` },
                ]),
                ...result.data.map((service) => serviceJsonLd(service, locale)),
              ]),
            }}
          />
        </>
      )}
    </div>
  );
}
