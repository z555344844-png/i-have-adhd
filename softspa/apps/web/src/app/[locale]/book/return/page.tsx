import { isLocale } from "@softspa/core";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound, redirect } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { getPaymentGateway } from "@/lib/payments/gateway";
import { settlePayment } from "@/lib/payments/settle";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const dynamic = "force-dynamic";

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
    path: "/book/return",
    title: t("processing"),
    description: t("processingBody"),
    noIndex: true,
  });
}

/**
 * Where the gateway sends the customer after they pay.
 *
 * This page asks the gateway what happened rather than believing the query
 * string. HyperPay appends a `resourcePath`, and trusting a URL parameter to
 * decide whether someone paid would mean anyone could grant themselves a
 * treatment by editing it.
 *
 * It races the webhook, deliberately. Whichever arrives first confirms the
 * booking; `confirm_paid` is idempotent so the second is a no-op. Relying on
 * the webhook alone leaves a customer staring at a spinner whenever one is
 * dropped, and relying on the redirect alone loses the booking whenever
 * someone closes the tab.
 */
export default async function PaymentReturnPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ id?: string; resourcePath?: string; method?: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);

  const query = await searchParams;
  const t = await getTranslations("book.payment");

  const gateway = getPaymentGateway();
  const checkoutId = extractCheckoutId(query);

  if (!gateway || !checkoutId) {
    return <Message title={t("failed")} body={t("failedBody")} cta={t("tryAgain")} />;
  }

  let outcome;
  try {
    // Ask the gateway. Never the query string.
    const payment = await gateway.getStatus(
      checkoutId,
      (query.method as "mada" | "card" | "apple_pay") ?? "card",
    );
    outcome = await settlePayment(payment);
  } catch {
    // We could not reach the gateway to find out. The webhook is still
    // coming, so this is not necessarily a failure — say so honestly rather
    // than telling the customer their payment failed.
    return <Message title={t("needsAttention")} body={t("needsAttentionBody")} />;
  }

  switch (outcome.kind) {
    case "confirmed":
      redirect(`/${locale}/book/confirmed?reference=${encodeURIComponent(outcome.reference)}`);
      break;

    case "pending":
      // Still with the bank. The webhook will finish it.
      return <Message title={t("processing")} body={t("processingBody")} />;

    case "failed":
      return <Message title={t("failed")} body={t("failedBody")} cta={t("tryAgain")} />;

    case "needs_attention":
      // Their money moved. Never show a bare error — tell them we have it.
      return <Message title={t("needsAttention")} body={t("needsAttentionBody")} />;
  }
}

/**
 * HyperPay returns `resourcePath` like
 * `/v1/checkouts/{id}/payment`; older configurations send `id` directly.
 */
function extractCheckoutId(query: { id?: string; resourcePath?: string }): string | null {
  if (query.id && /^[A-Za-z0-9._-]{8,128}$/.test(query.id)) return query.id;

  const match = /\/v1\/checkouts\/([A-Za-z0-9._-]{8,128})\/payment/.exec(query.resourcePath ?? "");
  return match?.[1] ?? null;
}

function Message({ title, body, cta }: { title: string; body: string; cta?: string }) {
  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center sm:px-6">
      <h1 className="text-2xl font-semibold text-primary">{title}</h1>
      <p className="mt-4 text-muted">{body}</p>
      {cta && (
        <Link
          href="/book"
          className="mt-10 inline-block rounded-md bg-primary px-6 py-3 text-sm font-medium text-primary-contrast transition-colors hover:bg-primary-hover"
        >
          {cta}
        </Link>
      )}
    </div>
  );
}
