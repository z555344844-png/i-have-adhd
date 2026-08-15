import { isLocale } from "@softspa/core";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Link } from "@/i18n/navigation";

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);

  const t = await getTranslations("home");

  return (
    <>
      <section className="mx-auto max-w-6xl px-4 py-24 sm:px-6 sm:py-32">
        {/*
          `max-w-2xl` on the copy, not the section: a calm layout needs a short
          measure. Full-width Arabic body text at 1440px is unreadable.
        */}
        <div className="max-w-2xl">
          <h1 className="text-4xl font-semibold leading-tight text-primary sm:text-5xl">
            {t("hero.heading")}
          </h1>
          <p className="mt-6 text-lg text-muted">{t("hero.body")}</p>

          <div className="mt-10 flex flex-wrap gap-4">
            <Link
              href="/book"
              className="rounded-md bg-primary px-6 py-3 text-base font-medium text-primary-contrast transition-colors hover:bg-primary-hover"
            >
              {t("hero.primaryCta")}
            </Link>
            <Link
              href="/services"
              className="rounded-md border border-border px-6 py-3 text-base font-medium text-ink transition-colors hover:bg-surface-muted"
            >
              {t("hero.secondaryCta")}
            </Link>
          </div>
        </div>
      </section>

      <section
        aria-labelledby="promise-heading"
        className="border-y border-border bg-surface-muted"
      >
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <h2 id="promise-heading" className="text-2xl font-semibold text-primary">
            {t("promise.heading")}
          </h2>
          <ul className="mt-10 grid gap-8 md:grid-cols-3">
            {(["calm", "care", "clean"] as const).map((key) => (
              <li key={key} className="rounded-lg bg-surface p-6 shadow-soft-sm">
                <h3 className="text-base font-semibold text-ink">{t(`promise.${key}.title`)}</h3>
                <p className="mt-2 text-sm text-muted">{t(`promise.${key}.body`)}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-20 sm:px-6 md:grid-cols-3">
        <TeaserCard
          heading={t("services.heading")}
          body={t("services.body")}
          cta={t("services.cta")}
          href="/services"
        />
        <TeaserCard
          heading={t("branches.heading")}
          body={t("branches.body")}
          cta={t("branches.cta")}
          href="/branches"
        />
        <TeaserCard
          heading={t("gifts.heading")}
          body={t("gifts.body")}
          cta={t("gifts.cta")}
          href="/gifts"
        />
      </div>
    </>
  );
}

function TeaserCard({
  heading,
  body,
  cta,
  href,
}: {
  heading: string;
  body: string;
  cta: string;
  href: string;
}) {
  return (
    <section className="rounded-lg border border-border bg-surface p-8">
      <h2 className="text-xl font-semibold text-primary">{heading}</h2>
      <p className="mt-3 text-sm text-muted">{body}</p>
      <Link
        href={href}
        className="mt-6 inline-block text-sm font-medium text-primary underline underline-offset-4"
      >
        {cta}
      </Link>
    </section>
  );
}
