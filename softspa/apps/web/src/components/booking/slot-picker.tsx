import { type Locale, type Slot, localeTag } from "@softspa/core";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

export interface SlotDay {
  dateKey: string;
  slots: Slot[];
}

/**
 * Times, grouped by day.
 *
 * Rendered on the server and navigated by links rather than held in client
 * state, so choosing a time re-reads availability. A slot picked from a
 * ten-minute-old snapshot is the most likely way to reach the "that time has
 * gone" error, and this makes the window as small as a page load.
 */
export async function SlotPicker({
  slots,
  locale,
  baseHref,
}: {
  slots: SlotDay[];
  locale: Locale;
  baseHref: string;
}) {
  const t = await getTranslations("book");

  const dayFormatter = new Intl.DateTimeFormat(localeTag[locale], {
    timeZone: "Asia/Riyadh",
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const timeFormatter = new Intl.DateTimeFormat(localeTag[locale], {
    timeZone: "Asia/Riyadh",
    hour: "numeric",
    minute: "2-digit",
  });

  const todayKey = riyadhToday();
  const tomorrowKey = riyadhToday(1);

  return (
    <div className="space-y-8">
      {slots.map((day) => (
        <section key={day.dateKey}>
          <h3 className="text-sm font-semibold text-ink">
            {day.dateKey === todayKey
              ? t("today")
              : day.dateKey === tomorrowKey
                ? t("tomorrow")
                : dayFormatter.format(new Date(`${day.dateKey}T12:00:00Z`))}
          </h3>

          <ul className="mt-3 flex flex-wrap gap-2">
            {day.slots.map((slot) => (
              <li key={slot.startsAt}>
                <Link
                  href={`${baseHref}&slot=${encodeURIComponent(slot.startsAt)}`}
                  // `dir="ltr"` keeps 10:30 reading left-to-right inside an
                  // otherwise right-to-left page.
                  dir="ltr"
                  className="tabular block rounded-md border border-border bg-surface px-4 py-2 text-sm text-ink transition-colors hover:border-primary hover:text-primary"
                >
                  {timeFormatter.format(new Date(slot.startsAt))}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function riyadhToday(offsetDays = 0): string {
  const now = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Riyadh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}
