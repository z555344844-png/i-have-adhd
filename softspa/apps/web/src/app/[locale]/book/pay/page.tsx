import { isLocale } from "@softspa/core";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { isValidPaymentReference } from "@/lib/payments/reference";
import { buildPageMetadata, absoluteUrl } from "@/lib/seo/metadata";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = await getTranslations({ locale, namespace: "book.payment" });

  return buildPageMetadata({
    locale,
    path: "/book/pay",
    title: t("heading"),
    description: t("securedBy"),
    noIndex: true,
  });
}

const BRANDS: Record<string, string> = {
  mada: "MADA",
  card: "VISA MASTER",
  apple_pay: "APPLEPAY",
};

/**
 * The card page.
 *
 * HyperPay's COPYandPAY widget renders the card form itself, inside its own
 * iframe. That is the point: card details never touch our origin, our DOM or
 * our logs, which keeps the whole application out of PCI-DSS scope beyond
 * SAQ-A.
 *
 * The consequence is that this page must load a script from HyperPay, which
 * our nonce-based CSP otherwise forbids. The allowance is scoped to the
 * gateway's exact origin and to this route only.
 */
export default async function PayPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ checkout?: string; method?: string; ref?: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);

  const query = await searchParams;
  const t = await getTranslations("book.payment");
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  const checkoutId = query.checkout;
  const method = query.method ?? "card";

  // A malformed reference or checkout id means a hand-edited URL. Nothing
  // here is sensitive, but there is also nothing useful to render.
  if (!checkoutId || !/^[A-Za-z0-9._-]{8,128}$/.test(checkoutId)) notFound();
  if (query.ref && !isValidPaymentReference(query.ref)) notFound();

  const baseUrl = process.env.HYPERPAY_BASE_URL ?? "https://eu-test.oppwa.com";
  const scriptUrl = `${baseUrl}/v1/paymentWidgets.js?checkoutId=${encodeURIComponent(checkoutId)}`;
  const returnUrl = absoluteUrl(`/${locale}/book/return`);

  return (
    <div className="mx-auto max-w-xl px-4 py-16 sm:px-6">
      <h1 className="text-2xl font-semibold text-primary">{t("heading")}</h1>
      <p className="mt-2 text-sm text-muted">{t("securedBy")}</p>

      {/*
        HyperPay replaces this form in place. `data-brands` decides which
        payment methods the widget offers, and must match the entity the
        checkout was created against.
      */}
      <form
        action={returnUrl}
        className="paymentWidgets mt-8"
        data-brands={BRANDS[method] ?? BRANDS.card}
      />

      <script src={scriptUrl} nonce={nonce} async />

      <p className="mt-10 text-center text-sm text-muted">
        <Link href="/book" className="underline underline-offset-4 hover:text-primary">
          {t("tryAgain")}
        </Link>
      </p>
    </div>
  );
}
