import { isLocale, pickLocale } from "@softspa/core";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { FixtureCatalogueSource, getCatalogueSource, loadCatalogue } from "@/lib/catalogue";
import { branchJsonLd, breadcrumbJsonLd, serializeJsonLd } from "@/lib/seo/jsonld";
import { buildPageMetadata } from "@/lib/seo/metadata";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = await getTranslations({ locale, namespace: "branches.meta" });

  return buildPageMetadata({
    locale,
    path: "/branches",
    title: t("title"),
    description: t("description"),
  });
}

export default async function BranchesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);

  const t = await getTranslations("branches");
  const nav = await getTranslations("nav");
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  // Resolving the source must happen INSIDE loadCatalogue. It can throw — the
  // production guard does exactly that until Odoo is wired — and a throw out
  // here escapes to the error boundary and 500s a marketing page instead of
  // degrading to a graceful message.
  const result = await loadCatalogue(() => {
    const source = getCatalogueSource();
    // Unpublished branches still appear, marked "opening soon" — the brief
    // calls out a Riyadh branch launching soon, and hiding it entirely wastes
    // the interest it generates.
    return source instanceof FixtureCatalogueSource
      ? source.listAllBranches()
      : source.listBranches();
  });

  return (
    <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
      <h1 className="text-3xl font-semibold text-primary sm:text-4xl">{t("heading")}</h1>
      <p className="mt-4 max-w-2xl text-muted">{t("intro")}</p>

      {result.status !== "ok" ? (
        <p role="status" className="mt-12 rounded-lg bg-surface-muted p-6 text-muted">
          {t("empty")}
        </p>
      ) : (
        <>
          <ul className="mt-12 grid gap-6 md:grid-cols-2">
            {result.data.map((branch) => (
              <li
                key={branch.id}
                id={branch.slug}
                className="rounded-lg border border-border bg-surface p-8"
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-semibold text-ink">
                      {pickLocale(branch.name, locale)}
                    </h2>
                    <p className="mt-1 text-sm text-muted">{pickLocale(branch.city, locale)}</p>
                  </div>
                  {!branch.published && (
                    <span className="shrink-0 rounded-full bg-accent px-3 py-1 text-xs font-medium text-accent-contrast">
                      {t("openingSoon")}
                    </span>
                  )}
                </div>

                <address className="mt-5 not-italic text-sm text-muted">
                  {pickLocale(branch.address, locale)}
                </address>

                <div className="mt-6 flex flex-wrap gap-3">
                  <a
                    href={`tel:${branch.phone}`}
                    dir="ltr"
                    className="rounded-md border border-border px-4 py-2 text-sm text-ink transition-colors hover:bg-surface-muted"
                  >
                    {t("call")}
                  </a>

                  {branch.latitude !== null && branch.longitude !== null && (
                    <a
                      href={`https://maps.google.com/?q=${branch.latitude},${branch.longitude}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-md border border-border px-4 py-2 text-sm text-ink transition-colors hover:bg-surface-muted"
                    >
                      {t("directions")}
                    </a>
                  )}

                  {branch.published && (
                    <Link
                      href={`/book?branch=${branch.id}`}
                      className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-contrast transition-colors hover:bg-primary-hover"
                    >
                      {t("bookHere")}
                    </Link>
                  )}
                </div>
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
                  { name: nav("branches"), path: `/${locale}/branches` },
                ]),
                // Only published branches get a DaySpa entry — telling Google
                // a location is open when it isn't earns a listing penalty.
                ...result.data
                  .filter((branch) => branch.published)
                  .map((branch) => branchJsonLd(branch, locale)),
              ]),
            }}
          />
        </>
      )}
    </div>
  );
}
