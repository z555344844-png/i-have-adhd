import {
  type Branch,
  type Locale,
  type Service,
  type Slot,
  formatDuration,
  formatMoney,
  isLocale,
  pickLocale,
  riyadhDateKey,
} from "@softspa/core";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { BookingForm } from "@/components/booking/booking-form";
import { SlotPicker } from "@/components/booking/slot-picker";
import { Link } from "@/i18n/navigation";
import { getAddonClient } from "@/lib/booking/client";
import { getPaymentGateway } from "@/lib/payments/gateway";
import { getCatalogueSource, loadCatalogue, loadFromCatalogue } from "@/lib/catalogue";
import { buildPageMetadata } from "@/lib/seo/metadata";

/** How far ahead the picker offers times. */
const BOOKING_WINDOW_DAYS = 21;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = await getTranslations({ locale, namespace: "book.meta" });

  return buildPageMetadata({
    locale,
    path: "/book",
    title: t("title"),
    description: t("description"),
    // The flow carries a chosen slot in the URL. Indexing those would put
    // stale, unbookable times in search results.
    noIndex: true,
  });
}

type SearchParams = Promise<{
  branch?: string;
  service?: string;
  slot?: string;
}>;

/**
 * The booking flow, as four steps driven by the URL.
 *
 * No client-side state machine: each step is a server render keyed on search
 * params. That means the back button works, a link can be shared with a
 * chosen branch and service already filled in, and availability is read
 * fresh on every step rather than from a snapshot taken when the page loaded.
 */
export default async function BookPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: SearchParams;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);

  const query = await searchParams;
  const t = await getTranslations("book");

  const branchId = toId(query.branch);
  const serviceId = toId(query.service);

  const branchResult = await loadFromCatalogue(getCatalogueSource, (source) =>
    source.listBranches(),
  );

  if (branchResult.status !== "ok") {
    return (
      <Shell heading={t("heading")}>
        <p role="status" className="rounded-lg bg-surface-muted p-6 text-muted">
          {t("slotsUnavailable")}
        </p>
      </Shell>
    );
  }

  const branch = branchResult.data.find((candidate) => candidate.id === branchId);

  // Step 1 — branch.
  if (!branch) {
    return (
      <Shell heading={t("heading")}>
        <Step title={t("chooseBranch")}>
          <ul className="grid gap-4 sm:grid-cols-2">
            {branchResult.data.map((candidate) => (
              <li key={candidate.id}>
                <Link
                  href={`/book?branch=${candidate.id}`}
                  className="block rounded-lg border border-border bg-surface p-6 transition-colors hover:border-primary"
                >
                  <span className="block font-semibold text-ink">
                    {pickLocale(candidate.name, locale)}
                  </span>
                  <span className="mt-1 block text-sm text-muted">
                    {pickLocale(candidate.city, locale)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Step>
      </Shell>
    );
  }

  const serviceResult = await loadFromCatalogue(getCatalogueSource, (source) =>
    source.listServices({ branchId: branch.id }),
  );
  const service =
    serviceResult.status === "ok"
      ? serviceResult.data.find((candidate) => candidate.id === serviceId)
      : undefined;

  // Step 2 — service.
  if (!service) {
    return (
      <Shell heading={t("heading")}>
        <Chosen label={t("steps.branch")} value={pickLocale(branch.name, locale)} href="/book" />
        <Step title={t("chooseService")}>
          {serviceResult.status !== "ok" ? (
            <p role="status" className="rounded-lg bg-surface-muted p-6 text-muted">
              {t("slotsUnavailable")}
            </p>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2">
              {serviceResult.data.map((candidate) => (
                <li key={candidate.id}>
                  <Link
                    href={`/book?branch=${branch.id}&service=${candidate.id}`}
                    className="flex h-full flex-col rounded-lg border border-border bg-surface p-6 transition-colors hover:border-primary"
                  >
                    <span className="font-semibold text-ink">
                      {pickLocale(candidate.name, locale)}
                    </span>
                    <span className="mt-2 flex-1 text-sm text-muted">
                      {pickLocale(candidate.description, locale)}
                    </span>
                    <span className="mt-4 flex items-baseline justify-between">
                      <span dir="ltr" className="tabular font-semibold text-primary">
                        {formatMoney(candidate.priceHalalas, locale)}
                      </span>
                      <span className="text-sm text-muted">
                        {formatDuration(candidate.durationMinutes, locale)}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Step>
      </Shell>
    );
  }

  const slots = await loadSlots(branch.id, service.id);
  const chosenSlot =
    query.slot && slots.status === "ok"
      ? slots.data.find((slot) => slot.startsAt === query.slot)
      : undefined;

  // Step 3 — time.
  if (!chosenSlot) {
    return (
      <Shell heading={t("heading")}>
        <Chosen label={t("steps.branch")} value={pickLocale(branch.name, locale)} href="/book" />
        <Chosen
          label={t("steps.service")}
          value={pickLocale(service.name, locale)}
          href={`/book?branch=${branch.id}`}
        />
        <Step title={t("chooseTime")}>
          {slots.status === "unavailable" && (
            <p role="status" className="rounded-lg bg-surface-muted p-6 text-muted">
              {t("slotsUnavailable")}
            </p>
          )}
          {slots.status === "empty" && (
            <p className="rounded-lg bg-surface-muted p-6 text-muted">{t("noSlots")}</p>
          )}
          {slots.status === "ok" && (
            <SlotPicker
              slots={groupByDay(slots.data)}
              locale={locale}
              baseHref={`/book?branch=${branch.id}&service=${service.id}`}
            />
          )}
        </Step>
      </Shell>
    );
  }

  // Step 4 — details.
  return (
    <Shell heading={t("heading")}>
      <Chosen label={t("steps.branch")} value={pickLocale(branch.name, locale)} href="/book" />
      <Chosen
        label={t("steps.service")}
        value={pickLocale(service.name, locale)}
        href={`/book?branch=${branch.id}`}
      />
      <Chosen
        label={t("steps.time")}
        value={new Intl.DateTimeFormat(locale === "ar" ? "ar-SA" : "en-SA", {
          timeZone: "Asia/Riyadh",
          dateStyle: "full",
          timeStyle: "short",
        }).format(new Date(chosenSlot.startsAt))}
        href={`/book?branch=${branch.id}&service=${service.id}`}
      />

      <Step title={t("yourDetails")}>
        <BookingForm
          branch={branch}
          service={service}
          slot={chosenSlot}
          locale={locale}
          bookingEnabled={getAddonClient() !== undefined}
          paymentMethods={onlinePaymentMethods()}
        />
      </Step>
    </Shell>
  );
}

/** Only ever the methods the gateway is actually configured to take. */
function onlinePaymentMethods(): ("mada" | "card" | "apple_pay")[] {
  const gateway = getPaymentGateway();
  if (!gateway) return [];
  return gateway
    .supportedMethods()
    .filter((method): method is "mada" | "card" | "apple_pay" =>
      ["mada", "card", "apple_pay"].includes(method),
    );
}

async function loadSlots(branchId: number, serviceId: number) {
  const addon = getAddonClient();
  if (!addon) return { status: "unavailable" } as const;

  const today = new Date();
  const until = new Date(today.getTime() + BOOKING_WINDOW_DAYS * 86_400_000);

  return loadCatalogue<Slot>(() =>
    addon.slots({
      branchId,
      serviceId,
      fromDate: riyadhDateKey(today.toISOString()),
      toDate: riyadhDateKey(until.toISOString()),
    }),
  );
}

export interface SlotDay {
  dateKey: string;
  slots: Slot[];
}

function groupByDay(slots: Slot[]): SlotDay[] {
  const byDay = new Map<string, Slot[]>();
  for (const slot of slots) {
    // Group by the Riyadh day, not the UTC day. A 01:00 Riyadh slot belongs
    // to that morning, not to the previous evening.
    const key = riyadhDateKey(slot.startsAt);
    const bucket = byDay.get(key);
    if (bucket) bucket.push(slot);
    else byDay.set(key, [slot]);
  }

  return [...byDay.entries()]
    .map(([dateKey, daySlots]) => ({ dateKey, slots: daySlots }))
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey));
}

function toId(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}

function Shell({ heading, children }: { heading: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <h1 className="text-3xl font-semibold text-primary">{heading}</h1>
      <div className="mt-10 space-y-6">{children}</div>
    </div>
  );
}

function Step({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-4 text-lg font-semibold text-ink">{title}</h2>
      {children}
    </section>
  );
}

async function Chosen({ label, value, href }: { label: string; value: string; href: string }) {
  const t = await getTranslations("book");
  return (
    <div className="flex items-center justify-between rounded-lg bg-surface-muted px-5 py-3">
      <div>
        <span className="block text-xs text-muted">{label}</span>
        <span className="text-sm font-medium text-ink">{value}</span>
      </div>
      <Link href={href} className="text-sm text-primary underline underline-offset-4">
        {t("change")}
      </Link>
    </div>
  );
}

export type { Branch, Service, Locale };
