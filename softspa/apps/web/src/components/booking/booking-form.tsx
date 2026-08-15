"use client";

import {
  type Branch,
  type Locale,
  type Service,
  type Slot,
  formatDuration,
  formatMoney,
  pickLocale,
} from "@softspa/core";
import { useTranslations } from "next-intl";
import { useActionState, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { readAttribution } from "@/lib/analytics/attribution";
import { type BookingActionState, createBooking } from "@/lib/booking/actions";

const initialState: BookingActionState = { status: "idle" };

export function BookingForm({
  branch,
  service,
  slot,
  locale,
  bookingEnabled,
  paymentMethods,
}: {
  branch: Branch;
  service: Service;
  slot: Slot;
  locale: Locale;
  bookingEnabled: boolean;
  /** Online methods this configuration can actually take, today. */
  paymentMethods: ("mada" | "card" | "apple_pay")[];
}) {
  const t = useTranslations("book");
  const errors = useTranslations("book.errors");
  const [state, action] = useActionState(createBooking, initialState);

  // First-touch attribution, captured on the landing page. Submitted as
  // hidden fields so it lands on the Odoo record with the booking rather
  // than in a separate analytics store that disagrees with the ERP.
  const [attribution, setAttribution] = useState<{ source: string; campaign: string }>({
    source: "",
    campaign: "",
  });

  useEffect(() => {
    const stored = readAttribution(window.localStorage);
    if (stored) {
      setAttribution({ source: stored.source ?? "", campaign: stored.campaign ?? "" });
    }
  }, []);

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="branchId" value={branch.id} />
      <input type="hidden" name="serviceId" value={service.id} />
      <input type="hidden" name="startsAt" value={slot.startsAt} />
      <input type="hidden" name="quotedPriceHalalas" value={service.priceHalalas} />
      <input type="hidden" name="source" value={attribution.source} />
      <input type="hidden" name="campaign" value={attribution.campaign} />

      <Summary branch={branch} service={service} locale={locale} />

      {(state.errorKey || state.errorCode) && (
        <p
          role="alert"
          className="rounded-md border border-danger/40 bg-danger/5 px-4 py-3 text-sm text-danger"
        >
          {state.errorKey
            ? errors(state.errorKey as "nameRequired")
            : codeMessage(state.errorCode, locale)}
        </p>
      )}

      <Field label={t("form.name")}>
        <input
          name="name"
          required
          maxLength={120}
          autoComplete="name"
          defaultValue={state.values?.name ?? ""}
          placeholder={t("form.namePlaceholder")}
          className="w-full rounded-md border border-border bg-surface px-4 py-2.5 text-ink"
        />
      </Field>

      <Field label={t("form.phone")} help={t("form.phoneHelp")}>
        <input
          name="phone"
          required
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          // `dir="ltr"` so a number types left-to-right on an Arabic page.
          dir="ltr"
          defaultValue={state.values?.phone ?? ""}
          placeholder={t("form.phonePlaceholder")}
          className="tabular w-full rounded-md border border-border bg-surface px-4 py-2.5 text-ink"
        />
      </Field>

      <Field label={t("form.email")}>
        <input
          name="email"
          type="email"
          dir="ltr"
          autoComplete="email"
          defaultValue={state.values?.email ?? ""}
          className="w-full rounded-md border border-border bg-surface px-4 py-2.5 text-ink"
        />
      </Field>

      <Field label={t("form.notes")}>
        <textarea
          name="notes"
          rows={3}
          maxLength={1000}
          defaultValue={state.values?.notes ?? ""}
          placeholder={t("form.notesPlaceholder")}
          className="w-full rounded-md border border-border bg-surface px-4 py-2.5 text-ink"
        />
      </Field>

      <label className="flex items-start gap-3 text-sm text-muted">
        <input
          type="checkbox"
          name="marketingConsent"
          // Unticked by default. Pre-ticked marketing consent is not consent
          // under PDPL, and it is not how a calm brand behaves either.
          defaultChecked={false}
          className="mt-1"
        />
        <span>{t("form.marketing")}</span>
      </label>

      <PaymentChoice methods={paymentMethods} />

      <SubmitButton disabled={!bookingEnabled} />
    </form>
  );
}

/**
 * How to pay.
 *
 * Pay-on-arrival is the default and is always offered. It works when the
 * gateway is down, when a card is declined, and for customers who simply
 * prefer it — and a spa can take the money at reception, so there is no
 * reason to make online payment a gate on booking at all.
 */
function PaymentChoice({ methods }: { methods: ("mada" | "card" | "apple_pay")[] }) {
  const t = useTranslations("book.payment");

  const labels: Record<string, string> = {
    mada: t("mada"),
    card: t("card"),
    apple_pay: t("applePay"),
  };

  return (
    <fieldset className="rounded-lg border border-border bg-surface p-5">
      <legend className="px-2 text-sm font-semibold text-ink">{t("heading")}</legend>

      <label className="flex items-start gap-3 py-2 text-sm">
        <input
          type="radio"
          name="paymentMethod"
          value="on_arrival"
          defaultChecked
          className="mt-1"
        />
        <span>
          <span className="block text-ink">{t("onArrival")}</span>
          <span className="block text-xs text-muted">{t("onArrivalHelp")}</span>
        </span>
      </label>

      {methods.map((method) => (
        <label key={method} className="flex items-center gap-3 py-2 text-sm">
          <input type="radio" name="paymentMethod" value={method} />
          <span className="text-ink">{labels[method]}</span>
        </label>
      ))}

      {methods.length === 0 ? (
        <p className="mt-2 text-xs text-muted">{t("unavailable")}</p>
      ) : (
        <p className="mt-2 text-xs text-muted">{t("securedBy")}</p>
      )}
    </fieldset>
  );
}

function SubmitButton({ disabled }: { disabled: boolean }) {
  const t = useTranslations("book.form");
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending || disabled}
      className="w-full rounded-md bg-primary px-6 py-3 font-medium text-primary-contrast transition-colors hover:bg-primary-hover disabled:opacity-60"
    >
      {pending ? t("submitting") : t("submit")}
    </button>
  );
}

function Summary({
  branch,
  service,
  locale,
}: {
  branch: Branch;
  service: Service;
  locale: Locale;
}) {
  const t = useTranslations("book");

  return (
    <div className="rounded-lg border border-border bg-surface p-5">
      <h3 className="text-sm font-semibold text-ink">{t("summary")}</h3>
      <dl className="mt-4 space-y-2 text-sm">
        <div className="flex justify-between">
          <dt className="text-muted">{t("steps.branch")}</dt>
          <dd className="text-ink">{pickLocale(branch.name, locale)}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-muted">{t("steps.service")}</dt>
          <dd className="text-ink">{pickLocale(service.name, locale)}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-muted">{t("steps.time")}</dt>
          <dd className="text-ink">{formatDuration(service.durationMinutes, locale)}</dd>
        </div>
        <div className="flex justify-between border-t border-border pt-3">
          <dt className="font-medium text-ink">{t("total")}</dt>
          <dd dir="ltr" className="tabular font-semibold text-primary">
            {formatMoney(service.priceHalalas, locale)}
          </dd>
        </div>
      </dl>
      <p className="mt-2 text-xs text-muted">{t("vatIncluded")}</p>
    </div>
  );
}

function Field({
  label,
  help,
  children,
}: {
  label: string;
  help?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-ink">{label}</span>
      {children}
      {help && <span className="mt-1 block text-xs text-muted">{help}</span>}
    </label>
  );
}

/**
 * Messages for failures that come from Odoo rather than from validation.
 *
 * Duplicated from `AppError.customerMessage` because the error crosses a
 * server-action boundary as a plain code — sending the class would leak the
 * internal detail it carries.
 */
function codeMessage(code: string | undefined, locale: Locale): string {
  const messages: Record<string, { ar: string; en: string }> = {
    SLOT_UNAVAILABLE: {
      ar: "هذا الموعد لم يعد متاحاً. اختر وقتاً آخر ونسعد بخدمتك.",
      en: "That time is no longer available. Please choose another.",
    },
    SLOT_HOLD_EXPIRED: {
      ar: "انتهت مدة حجز الموعد المؤقت. اختر وقتك من جديد.",
      en: "Your temporary hold expired. Please pick your time again.",
    },
    PRICE_CHANGED: {
      ar: "تغيّر سعر الخدمة. راجع التفاصيل قبل إتمام الحجز.",
      en: "The price has changed. Please review before confirming.",
    },
    ODOO_UNAVAILABLE: {
      ar: "نظامنا غير متاح مؤقتاً. حاول بعد قليل أو تواصل معنا.",
      en: "Our system is briefly unavailable. Please try again shortly.",
    },
    PAYMENT_DECLINED: {
      ar: "رُفضت عملية الدفع من البنك. جرّب وسيلة دفع أخرى.",
      en: "Your bank declined the payment. Please try another method.",
    },
    NOT_FOUND: {
      ar: "لم نعثر على هذه الخدمة. اختر خدمة أخرى.",
      en: "We couldn't find that service. Please choose another.",
    },
  };

  const entry = messages[code ?? ""] ?? {
    ar: "حدث خطأ غير متوقع. فريقنا على علم بالأمر.",
    en: "Something went wrong. Our team has been notified.",
  };
  return entry[locale];
}
