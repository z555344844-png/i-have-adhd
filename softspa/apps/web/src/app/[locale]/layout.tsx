import { LOCALES, type Locale, isLocale, localeDirection, localeTag } from "@softspa/core";
import type { Metadata, Viewport } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations, setRequestLocale } from "next-intl/server";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ConsentBanner } from "@/components/consent-banner";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { organizationJsonLd, serializeJsonLd } from "@/lib/seo/jsonld";
import { buildPageMetadata, siteUrl } from "@/lib/seo/metadata";
import "../globals.css";

/**
 * Pre-render both locales at build time.
 *
 * Reading the nonce from `headers()` below opts each response out of being
 * served from the static cache, so the nonce in the HTML always belongs to
 * the request that carried the CSP header. That pairing is verified in the
 * e2e suite — a stale nonce would block every script on the page while the
 * markup still looked perfectly fine, which is not a failure anyone notices
 * by eye.
 */
export function generateStaticParams() {
  return LOCALES.map((locale) => ({ locale }));
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Never lock zoom. Pinch-to-zoom is how a lot of people read Arabic text on
  // a phone, and disabling it is an accessibility failure, not a polish item.
  maximumScale: 5,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FBFAF7" },
    { media: "(prefers-color-scheme: dark)", color: "#1C201D" },
  ],
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();

  const t = await getTranslations({ locale, namespace: "home.meta" });

  return {
    metadataBase: new URL(siteUrl()),
    ...buildPageMetadata({
      locale,
      path: "/",
      title: t("title"),
      description: t("description"),
    }),
    // Per-page titles append the brand; the home page sets it outright.
    title: {
      default: t("title"),
      template: locale === "ar" ? "%s — سوفت سبا" : "%s — Soft Spa",
    },
    icons: { icon: "/favicon.ico", apple: "/apple-touch-icon.png" },
    manifest: "/site.webmanifest",
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();

  // Required for static rendering — without it every page opts into dynamic.
  setRequestLocale(locale);

  const messages = await getMessages();
  const t = await getTranslations({ locale, namespace: "nav" });
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  return (
    <html
      lang={localeTag[locale as Locale]}
      dir={localeDirection[locale as Locale]}
      suppressHydrationWarning
    >
      <body className="min-h-dvh bg-background text-ink antialiased">
        <a href="#main" className="skip-link">
          {t("skipToContent")}
        </a>

        <NextIntlClientProvider messages={messages}>
          <div className="flex min-h-dvh flex-col">
            <SiteHeader locale={locale} />
            <main id="main" className="flex-1">
              {children}
            </main>
            <SiteFooter locale={locale} />
          </div>
          <ConsentBanner />
        </NextIntlClientProvider>

        <script
          type="application/ld+json"
          nonce={nonce}
          // Serialised through serializeJsonLd, which escapes `<`.
          dangerouslySetInnerHTML={{
            __html: serializeJsonLd(organizationJsonLd(locale)),
          }}
        />
      </body>
    </html>
  );
}
